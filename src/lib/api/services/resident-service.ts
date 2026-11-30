import { feeCodeService } from "$api/services/fee-code-service";
import type { ResidentRecord, UserRecord } from "$lib/types";
import { ReservationType, TRANSACTION_TYPE_CONFIG, TransactionType } from "$lib/types";
import { auth } from "$state/auth.svelte";
import { parseCSVAmount } from "$utils/math";
import { isUuid, parseDateWeight, parseDbDate, parseDbUuid } from "$utils/parsers";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";
import { feeScheduleService } from "./fee-schedule-service";
import { fundAccountService } from "./fund-account-service";
import { termService } from "./term-service";

function mapDbUserToUserRecord(u: any): UserRecord {
  if (!u) {
    return {} as UserRecord;
  }
  return {
    id: u.id,
    email: u.email,
    lastName: u.last_name || "",
    firstName: u.first_name || "",
    middleName: u.middle_name || "",
    suffix: u.suffix || "",
    displayName: u.display_name || "",
    displayNameFormal: u.display_name_fl || "",
    studentNo: u.student_no || "",
    college: u.college || "",
    program: u.degree_program || "",
    tags: Array.isArray(u.tags) ? u.tags.join(":") : u.tags || "",
    metadata: u.metadata ?? null,
    permissions: Array.isArray(u.permissions) ? u.permissions : []
  };
}

function mapUserRecordToDb(data: Partial<UserRecord>): Record<string, any> {
  const payload: Record<string, any> = {};
  if (data.email !== undefined) {
    payload.email = data.email.trim().toLowerCase();
  }
  if (data.lastName !== undefined) {
    payload.last_name = data.lastName.trim().toUpperCase();
  }
  if (data.firstName !== undefined) {
    payload.first_name = data.firstName.trim().toUpperCase();
  }
  if (data.middleName !== undefined) {
    payload.middle_name = data.middleName.trim().toUpperCase();
  }
  if (data.suffix !== undefined) {
    payload.suffix = data.suffix.trim().toUpperCase();
  }
  if (data.studentNo !== undefined) {
    payload.student_no = data.studentNo;
  }
  if (data.college !== undefined) {
    payload.college = data.college;
  }
  if (data.program !== undefined) {
    payload.degree_program = data.program;
  }
  if (data.tags !== undefined) {
    payload.tags = data.tags
      ? data.tags
          .split(/[,:]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
  }
  if (data.permissions !== undefined) {
    payload.permissions = Array.isArray(data.permissions) ? data.permissions : [];
  }
  if (data.metadata !== undefined) {
    const nextMeta: Record<string, string> = {};
    if (data.metadata) {
      for (const [k, v] of Object.entries(data.metadata)) {
        const trimmed = String(v ?? "").trim();
        if (trimmed && trimmed.toUpperCase() !== "N/A") {
          nextMeta[k] = trimmed;
        }
      }
    }
    payload.metadata = Object.keys(nextMeta).length > 0 ? nextMeta : null;
  }
  return payload;
}

export const residentService = {
  async fetchResidents(
    bypassCache = false,
    term?: number | null,
    includeFinancials = true,
    residentId?: string | null
  ): Promise<ResidentRecord[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    const termScope = term && !auth.isResident ? term : null;
    const resScope = residentId && isUuid(residentId) ? residentId : null;
    const scopeSuffix = `${termScope || "all"}:${resScope || "all"}`;
    const accKey = `table:reservations:${scopeSuffix}`;
    const jgKey = `table:journal_groups_items:${scopeSuffix}`;

    const [accData, journalGroups] = await Promise.all([
      cachedQuery(
        accKey,
        () =>
          fetchAllSupabaseRows(() => {
            let query = sb
              .from("reservations")
              .select(
                "*, resident:users!resident_id(id, email, display_name, display_name_fl, student_no, college, degree_program)"
              );
            if (termScope) {
              query = query.eq("term_id", termScope);
            }
            if (resScope) {
              query = query.eq("resident_id", resScope);
            }
            return query.order("created_at", { ascending: true }).order("id", { ascending: true });
          }),
        { bypassCache }
      ),
      includeFinancials
        ? cachedQuery(
            jgKey,
            () =>
              fetchAllSupabaseRows(() => {
                let query = sb
                  .from("journal_groups")
                  .select("id, resident_id, term_id, type, journal(id, group_id, fee_code, value)");
                if (termScope) {
                  query = query.eq("term_id", termScope);
                }
                if (resScope) {
                  query = query.eq("resident_id", resScope);
                }
                return query
                  .order("created_at", { ascending: true })
                  .order("id", { ascending: true });
              }),
            { bypassCache }
          )
        : Promise.resolve([])
    ]);

    const journalList: any[] = [];
    for (const g of journalGroups) {
      for (const item of g.journal || []) {
        journalList.push({
          ...g,
          id: item.id,
          group_id: item.group_id,
          fee_code: item.fee_code,
          value: item.value
        });
      }
    }

    let currentUserId: string | null = null;
    if (auth.isResident && auth.user) {
      currentUserId = auth.userId;
    }

    const targetAccounts = currentUserId
      ? accData.filter((a: any) => a.resident_id === currentUserId)
      : accData;

    const pmtWaived = TRANSACTION_TYPE_CONFIG[TransactionType.WAIVED].val;
    const isWaivedEntry = (t: string) =>
      t === pmtWaived || (t && t.toUpperCase().includes("WAIVED"));

    const feeConfigs = includeFinancials ? await feeCodeService.getFeeCodes(bypassCache) : [];
    const feeSchedRows = includeFinancials
      ? await cachedQuery(
          "table:fee_schedule:all",
          async () => {
            const { data, error } = await sb
              .from("fee_schedule")
              .select("term_id, fee_code_id, amount, collection_periods");
            if (error) {
              handleSupabaseError(error);
            }
            return data || [];
          },
          { bypassCache }
        )
      : [];
    const feeSchedMap = new Map<string, { amount: number; collectionPeriods: number }>();
    for (const schedRow of feeSchedRows || []) {
      feeSchedMap.set(`${schedRow.term_id}_${schedRow.fee_code_id}`, {
        amount: Number(schedRow.amount || 0),
        collectionPeriods: Math.max(1, Number(schedRow.collection_periods || 1))
      });
    }
    const result = targetAccounts
      .map((row: any) => {
        const u = (Array.isArray(row.resident) ? row.resident[0] : row.resident) || {};
        const termId: number = row.term_id;
        const resId = (row.resident_id || "").toLowerCase();

        const filtered = journalList.filter((j: any) => {
          if (j.term_id !== termId) {
            return false;
          }
          const accId = (j.resident_id || "").toLowerCase().trim();
          return (resId && accId === resId) || (u.id && accId === u.id.toLowerCase());
        });

        const financials: Record<string, number> = {};
        let totalBase = 0;
        let paid = 0;
        let waived = 0;

        const feeBalances: Record<
          string,
          { base: number; paid: number; waived: number; balance: number; collectionPeriods: number }
        > = {};
        for (const cfg of feeConfigs) {
          if (cfg.isMandatory) {
            const feePaid = filtered
              .filter((j: any) => String(j.fee_code) === cfg.id && !isWaivedEntry(j.type || ""))
              .reduce((sum: number, j: any) => sum + parseCSVAmount(j.value), 0);
            const feeWaived = filtered
              .filter((j: any) => String(j.fee_code) === cfg.id && isWaivedEntry(j.type || ""))
              .reduce((sum: number, j: any) => sum + parseCSVAmount(j.value), 0);
            const sched = feeSchedMap.get(`${termId}_${cfg.id}`);
            const feeBase = sched?.amount ?? 0;

            feeBalances[cfg.id] = {
              base: feeBase,
              paid: feePaid,
              waived: feeWaived,
              balance: feeBase - feePaid - feeWaived,
              collectionPeriods: sched?.collectionPeriods ?? 1
            };

            totalBase += feeBase;
            paid += feePaid;
            waived += feeWaived;
          }
        }
        const bal = totalBase - paid - waived;

        return {
          id: row.id,
          residentId: row.resident_id || "",
          termId,
          room: row.room || "",
          bed: row.bed || "",
          ceRefNo: row.ce_ref_no || "",
          ceIssued: row.ce_issued || "",
          ceLink:
            (row.ce_link || "").trim() ||
            (row.ce_issued && row.ce_ref_no ? `/clearance/${row.ce_ref_no}` : ""),
          notes: row.notes || "",
          issuerId: row.issuer_id || "",
          checkInDate: row.check_in_date || "",
          type: row.type || "",
          email: u.email || "",
          name: u.display_name || "",
          stno: u.student_no || "",
          ...(financials as any),
          feeBalances,
          totalBase,
          paid,
          waived,
          bal,
          isFullyPaid: bal <= 0,
          college: u.college || "",
          program: u.degree_program || "",
          ceFullName: u.display_name_fl || "",
          ledgerId: row.id
        };
      })
      .filter((r: any) => r.residentId && r.residentId !== "") as ResidentRecord[];

    if (auth.isResident) {
      result.sort((a, b) => b.termId - a.termId);
    }

    return result;
  },

  async fetchResidentStatus(term?: number | null, bypassCache = false): Promise<any> {
    if (!supabase) {
      return null;
    }

    const email = (auth.user?.email || "").toLowerCase().trim();
    if (!email) {
      return null;
    }

    return cachedQuery(
      `resident_status:${email}:${term || "active"}`,
      () => this._fetchResidentStatusUncached(email, term),
      { bypassCache }
    );
  },

  async _fetchResidentStatusUncached(email: string, term?: number | null): Promise<any> {
    if (!supabase) {
      return null;
    }
    const sb = supabase;

    const { data: userRow, error: userErr } = await supabase
      .from("users_view")
      .select("*")
      .ilike("email", email)
      .maybeSingle();
    if (userErr) {
      handleSupabaseError(userErr);
    }

    const [activeTermObj, academicTerms, fundAccounts] = await Promise.all([
      termService.getActiveTerm(),
      termService.getTerms(),
      fundAccountService.getFundAccounts()
    ]);
    const activeTerm = activeTermObj ? String(activeTermObj.termId) : "";
    const targetTermId = Number(term || activeTerm);
    const feeSchedule = Number.isFinite(targetTermId)
      ? await feeScheduleService.getScheduleForTerm(targetTermId)
      : [];

    const [accRes, journalGroups, journalItems, currRes, termAccRes, receiptsList] =
      await Promise.all([
        userRow
          ? supabase.from("reservations").select("*").eq("resident_id", userRow.id)
          : Promise.resolve({ data: [], error: null }),
        userRow?.id
          ? fetchAllSupabaseRows(() =>
              sb
                .from("journal_groups")
                .select("*")
                .eq("resident_id", userRow.id)
                .order("created_at", { ascending: true })
                .order("id", { ascending: true })
            )
          : Promise.resolve([]),
        userRow?.id
          ? fetchAllSupabaseRows(() =>
              sb
                .from("journal")
                .select("*")
                .order("created_at", { ascending: true })
                .order("id", { ascending: true })
            )
          : Promise.resolve([]),
        supabase
          .from("registrations")
          .select("*")
          .ilike("email", email)
          .eq("term_id", activeTerm)
          .order("timestamp", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("reservations")
          .select("resident_id, room, bed, term_id")
          .eq("term_id", targetTermId),
        userRow?.id
          ? fetchAllSupabaseRows(() => sb.from("acknowledgment_receipts").select("*"))
          : Promise.resolve([])
      ]);
    if (accRes.error) {
      handleSupabaseError(accRes.error);
    }
    if (currRes.error) {
      handleSupabaseError(currRes.error);
    }
    if (termAccRes.error) {
      handleSupabaseError(termAccRes.error);
    }

    const currentUser = userRow || null;
    const userAccounts: any[] = accRes.data || [];
    const currEntryData = currRes.data;

    const statusGroupMap = new Map<string, any>();
    (journalGroups || []).forEach((g: any) => {
      statusGroupMap.set(g.id, g);
    });
    const journalList = (journalItems || [])
      .map((item: any) => {
        const g = statusGroupMap.get(item.group_id);
        if (!g) {
          return null;
        }
        return {
          ...g,
          id: item.id,
          group_id: item.group_id,
          fee_code: item.fee_code,
          value: item.value
        };
      })
      .filter(Boolean);

    const receiptMap = new Map<string, any>();
    (receiptsList || []).forEach((r: any) => {
      if (r.group_id) {
        receiptMap.set(r.group_id, r);
      }
    });

    const groupedTransactions = new Map<string, any>();
    for (const j of journalList) {
      if (term != null && j.term_id !== term) {
        continue;
      }
      const groupKey = j.group_id || j.id;
      const val = parseCSVAmount(j.value);
      const existing = groupedTransactions.get(groupKey);
      if (existing) {
        existing.amount += val;
        continue;
      }
      const receiptRow = receiptMap.get(groupKey);
      const dateIssued = receiptRow?.date_issued || "";
      const rawReceiptUrl = (receiptRow?.receipt_url || "").trim();
      const receiptUrl =
        rawReceiptUrl || (receiptRow && dateIssued ? `/receipt/${receiptRow.id}` : "");
      const receipt = receiptRow
        ? {
            id: receiptRow.id,
            groupId: groupKey,
            dateIssued,
            receiptUrl
          }
        : null;

      groupedTransactions.set(groupKey, {
        id: groupKey,
        date: j.date,
        type: j.type || "",
        amount: val,
        termId: j.term_id ?? null,
        fundAccountId: j.fund_account_id || "",
        notes: j.notes || "",
        creatorEmail: j.creator_id || j.creator_email || "",
        receipt,
        runningBalance: 0
      });
    }
    const transactions = Array.from(groupedTransactions.values());

    let globalBalance = 0;
    const sortedTransactions = [...transactions].sort(
      (a, b) => parseDateWeight(a.date) - parseDateWeight(b.date)
    );
    for (const t of sortedTransactions) {
      if (!t.type.toUpperCase().includes("WAIVED")) {
        globalBalance += t.amount;
      }
      t.runningBalance = globalBalance;
    }

    const pmtWaived = TRANSACTION_TYPE_CONFIG[TransactionType.WAIVED].val;
    const termJournals = journalList.filter((j: any) => j.term_id === targetTermId);

    const financials: Record<string, number> = {};
    let totalBase = 0;
    let paid = 0;
    let waived = 0;

    const feeConfigs = await feeCodeService.getFeeCodes();
    const feeBalances: Record<
      string,
      { base: number; paid: number; waived: number; balance: number; collectionPeriods: number }
    > = {};
    for (const cfg of feeConfigs) {
      if (cfg.isMandatory) {
        const feePaid = termJournals
          .filter((j: any) => String(j.fee_code) === cfg.id && j.type !== pmtWaived)
          .reduce((sum: number, j: any) => sum + parseCSVAmount(j.value), 0);
        const feeWaived = termJournals
          .filter((j: any) => String(j.fee_code) === cfg.id && j.type === pmtWaived)
          .reduce((sum: number, j: any) => sum + parseCSVAmount(j.value), 0);
        const sched = feeSchedule.find((f) => String(f.feeCodeId) === cfg.id);
        const feeBase = sched?.amount ?? 0;

        feeBalances[cfg.id] = {
          base: feeBase,
          paid: feePaid,
          waived: feeWaived,
          balance: feeBase - feePaid - feeWaived,
          collectionPeriods: Math.max(1, sched?.collectionPeriods ?? 1)
        };

        totalBase += feeBase;
        paid += feePaid;
        waived += feeWaived;
      }
    }
    const bal = totalBase - paid - waived;

    const targetAccount = userAccounts.find((a: any) => a.term_id === targetTermId) || null;

    const allTerms = [
      ...new Set(journalList.map((j: any) => j.term_id).filter((t: any): t is number => t != null))
    ];
    if (activeTermObj && !allTerms.includes(activeTermObj.termId)) {
      allTerms.push(activeTermObj.termId);
    }

    const fundAccountOptions = fundAccounts
      .filter((fa) => fa.status === "ACTIVE")
      .map((fa) => ({ value: fa.id, label: fa.label }));

    const isEvaluated = currEntryData?.evaluated ?? false;

    const college = currentUser ? (currentUser.college || "").split(",").pop()?.trim() || "" : "";
    const program = currentUser
      ? (currentUser.degree_program || "").split(":").pop()?.trim() || ""
      : "";

    const targetTermObj =
      academicTerms.find((t) => t.termId === targetTermId) || activeTermObj || null;

    return {
      isRegistered: !!(currentUser?.first_name && currentUser?.last_name),
      hasExistingAccounts: userAccounts.length > 0,
      hasActiveAccount: !!targetAccount,
      waitingForConfirmation: !!(currEntryData && !isEvaluated),
      activeTerm: targetTermObj,
      systemActiveTerm: activeTermObj ?? null,
      hasAcademicTerms: academicTerms.length > 0,
      allTerms: allTerms.sort().reverse(),
      fundAccountOptions,
      profile: currentUser
        ? {
            id: currentUser.id,
            email: currentUser.email,
            firstName: currentUser.first_name || "",
            lastName: currentUser.last_name || "",
            studentNo: currentUser.student_no || "",
            college,
            program,
            tags: Array.isArray(currentUser.tags)
              ? currentUser.tags.join(",")
              : currentUser.tags || "",
            suffix: currentUser.suffix || "",
            metadata: currentUser.metadata ?? null
          }
        : null,
      account: targetAccount
        ? {
            id: targetAccount.id || "",
            residentId: currentUser?.id || targetAccount.resident_id || "",
            ledgerId: targetAccount.id || "",
            email: currentUser?.email || "",
            termId: targetAccount.term_id,
            room: targetAccount.room || "",
            bed: targetAccount.bed || "",
            checkInDate: targetAccount.check_in_date || "",
            name: currentUser?.display_name || "",
            stno: currentUser?.student_no || "",
            ...(financials as any),
            feeBalances,
            totalBase,
            paid,
            waived,
            bal,
            isFullyPaid: bal <= 0,
            ceRefNo: targetAccount.ce_ref_no || "",
            ceIssued: targetAccount.ce_issued || "",
            ceLink:
              (targetAccount.ce_link || "").trim() ||
              (targetAccount.ce_issued && targetAccount.ce_ref_no
                ? `/clearance/${targetAccount.ce_ref_no}`
                : ""),
            college,
            program,
            type: (targetAccount.type || "").trim().toUpperCase()
          }
        : null,
      currEntry: currEntryData
        ? {
            room: currEntryData.room || "",
            bed: currEntryData.bed || "",
            lastName: currEntryData.last_name || "",
            firstName: currEntryData.first_name || "",
            college: currEntryData.college || "",
            program: currEntryData.program || "",
            studentNo: currEntryData.student_no || "",
            reservationType: (currEntryData.reservation_type || "").trim().toUpperCase(),
            suffix: currEntryData.suffix || "",
            nickname: currEntryData.nickname || "",
            livedFirstName: currEntryData.lived_first_name || "",
            livedLastName: currEntryData.lived_last_name || "",
            sex: currEntryData.sex || "",
            gender: currEntryData.gender || "",
            declineReason: (
              currEntryData.decline_reason ||
              currEntryData.declination_reason ||
              ""
            ).trim(),
            isEvaluated
          }
        : null,
      transactions: sortedTransactions.reverse(),
      occupiedBeds: (termAccRes.data || [])
        .filter((a: any) => a.room && a.bed && (!currentUser || a.resident_id !== currentUser.id))
        .map((a: any) => ({ room: (a.room || "").trim(), bed: (a.bed || "").trim() }))
    };
  },

  async changeReservationType(residentId: string, termId: number, newType: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("reservations")
      .update({ type: newType })
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Reservation row not found.");
  },

  async fetchUsers(bypassCache = false): Promise<UserRecord[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    const viewName = auth.isResident ? "resident_directory" : "users_view";
    const data = await cachedQuery(
      `table:${viewName}`,
      () =>
        fetchAllSupabaseRows(() => sb.from(viewName).select("*").order("id", { ascending: true })),
      { bypassCache }
    );
    return data.map(mapDbUserToUserRecord);
  },

  async fetchUserById(id: string, bypassCache = false): Promise<UserRecord | null> {
    if (!supabase || !isUuid(id)) {
      return null;
    }
    const sb = supabase;
    const viewName = auth.isResident ? "resident_directory" : "users_view";
    const row = await cachedQuery(
      `table:${viewName}:${id}`,
      async () => {
        const { data, error } = await sb.from(viewName).select("*").eq("id", id).maybeSingle();
        if (error) {
          handleSupabaseError(error);
        }
        return data;
      },
      { bypassCache }
    );
    return row ? mapDbUserToUserRecord(row) : null;
  },

  async updateUser(userId: string, data: Partial<UserRecord>): Promise<void> {
    if (!supabase) {
      return;
    }
    const payload = mapUserRecordToDb(data);
    const { data: updated, error } = await supabase
      .from("users")
      .update(payload)
      .eq("id", userId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(updated, "User not found");
  },

  async addUser(data: Partial<UserRecord>): Promise<void> {
    if (!supabase) {
      return;
    }
    const payload = mapUserRecordToDb(data);
    payload.id = data.id || crypto.randomUUID();
    const { error } = await supabase.from("users").insert(payload);
    if (error) {
      handleSupabaseError(error);
    }
  },

  async deleteUser(userId: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase.from("users").delete().eq("id", userId).select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "User not found in database");
  },

  async updateClearance(
    residentId: string,
    termId: number,
    data: { refNo: string; dateString: string; publicLink: string; issuerId: string }
  ): Promise<void> {
    if (!supabase) {
      return;
    }

    const rawCeLink = (data.publicLink || "").trim();
    const storedCeLink = rawCeLink && !rawCeLink.includes("/clearance/") ? rawCeLink : null;

    const { data: updated, error } = await supabase
      .from("reservations")
      .update({
        ce_ref_no: data.refNo,
        ce_issued: parseDbDate(data.dateString),
        ce_link: storedCeLink,
        issuer_id: parseDbUuid(data.issuerId)
      })
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(updated, "Resident reservation not found");
  },

  async registerResident(data: Record<string, any>): Promise<void> {
    if (!supabase) {
      throw new Error("Supabase client uninitialized");
    }

    const targetEmail = (data.email || "").toLowerCase();
    if (!targetEmail) {
      throw new Error("Missing email");
    }

    const resolvedReservationType = data.reservationType || ReservationType.STUDENT;

    if (
      !targetEmail.endsWith("@up.edu.ph") &&
      resolvedReservationType === ReservationType.STUDENT
    ) {
      throw new Error("Only @up.edu.ph email addresses are allowed for student reservations.");
    }

    const [academicTerms, activeTermRecord] = await Promise.all([
      termService.getTerms(),
      termService.getActiveTerm()
    ]);
    if (academicTerms.length === 0 || !activeTermRecord) {
      throw new Error(
        "Onboarding is currently unavailable because no active academic term is configured."
      );
    }
    const activeTerm = String(activeTermRecord.termId);

    const { data: userRows, error: userErr } = await supabase
      .from("users_view")
      .select("id")
      .ilike("email", targetEmail);
    if (userErr) {
      handleSupabaseError(userErr);
    }

    const targetUserId = userRows?.[0]?.id;
    let hasPreviousReservations = false;
    if (targetUserId) {
      const { data: resCheck, error: resErr } = await supabase
        .from("reservations")
        .select("id")
        .eq("resident_id", targetUserId)
        .neq("term_id", activeTerm)
        .limit(1);
      if (resErr) {
        handleSupabaseError(resErr);
      }
      hasPreviousReservations = (resCheck || []).length > 0;
    }

    let finalStudentNo = data.studentNo;
    if (resolvedReservationType !== ReservationType.STUDENT && !data.studentNo) {
      const randomUuid = crypto.randomUUID();
      finalStudentNo = `${resolvedReservationType}-${activeTerm}-${randomUuid}`;
    }

    const evaluated =
      resolvedReservationType === ReservationType.ALUMNUS && hasPreviousReservations;

    const { error: currErr } = await supabase.from("registrations").insert({
      email: targetEmail,
      room: data.room || "",
      bed: data.bed || "",
      last_name: (data.lastName || "").trim().toUpperCase(),
      first_name: (data.firstName || "").trim().toUpperCase(),
      college: data.college || "",
      program: data.program || "",
      student_no: finalStudentNo || "",
      check_in_date: parseDbDate(data.checkInDate),
      evaluated: evaluated,
      term_id: activeTermRecord?.termId ?? null,
      reservation_type: resolvedReservationType,
      suffix: (data.suffix || "").trim().toUpperCase(),
      nickname: (data.nickname || "").trim() || null,
      lived_first_name: (data.livedFirstName || "").trim().toUpperCase() || null,
      lived_last_name: (data.livedLastName || "").trim().toUpperCase() || null,
      sex: (data.sex || "").trim() || null,
      gender: (data.gender || "").trim() || null
    });

    if (currErr) {
      handleSupabaseError(currErr);
    }
  },

  async fetchAdminDashboardStats(
    termId: number,
    bypassCache = false
  ): Promise<{
    activeResidents: number;
    pendingReceipts: number;
    totalCollected: number;
    collectionRate: number;
  }> {
    if (!supabase) {
      return { activeResidents: 0, pendingReceipts: 0, totalCollected: 0, collectionRate: 0 };
    }
    const sb = supabase;
    return cachedQuery(
      `rpc:admin_dashboard_stats:${termId}`,
      async () => {
        const { data, error } = await sb.rpc("get_admin_dashboard_stats", {
          p_term_id: termId
        });
        if (error) {
          handleSupabaseError(error);
        }
        const row = Array.isArray(data) ? data[0] : data;
        return {
          activeResidents: Number(row?.active_residents ?? 0),
          pendingReceipts: Number(row?.pending_receipts ?? 0),
          totalCollected: Number(row?.total_collected ?? 0),
          collectionRate: Number(row?.collection_rate ?? 0)
        };
      },
      { bypassCache }
    );
  }
};
