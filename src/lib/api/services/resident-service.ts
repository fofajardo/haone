import { feeCodeService } from "$api/services/fee-code-service";
import type { PaginatedResponse, PaginationOptions, ResidentRecord, UserRecord } from "$lib/types";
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

export interface ResidentFilters {
  room?: string;
  search?: string;
}

export interface UserFilters {
  search?: string;
  college?: string;
  program?: string;
  tag?: string;
}

export const residentService = {
  async fetchResidents(
    bypassCache = false,
    term?: number | null,
    includeFinancials = true,
    residentId?: string | null,
    filters?: ResidentFilters,
    options?: PaginationOptions
  ): Promise<ResidentRecord[] | PaginatedResponse<ResidentRecord>> {
    if (!supabase) {
      return options?.page && options?.pageSize
        ? {
            items: [],
            totalCount: 0,
            page: options.page,
            pageSize: options.pageSize,
            totalPages: 0
          }
        : [];
    }
    const sb = supabase;
    const termScope = term && !auth.isResident ? term : null;
    const resScope = residentId && isUuid(residentId) ? residentId : null;
    const scopeSuffix = `${termScope || "all"}:${resScope || "all"}:${filters?.room || "all"}`;
    const isPaginated = Boolean(options?.page && options?.pageSize);

    if (isPaginated) {
      let query = includeFinancials
        ? sb.rpc(
            "get_reservations_summary",
            {
              p_term_id: termScope ?? null,
              p_resident_id: resScope ?? null
            },
            { count: "exact" }
          )
        : sb
            .from("reservations")
            .select(
              "*, resident:users!resident_id(id, email, display_name, display_name_fl, student_no, college, degree_program)",
              { count: "exact" }
            );
      if (!includeFinancials) {
        if (termScope) {
          query = query.eq("term_id", termScope);
        }
        if (resScope) {
          query = query.eq("resident_id", resScope);
        }
      }
      if (filters?.room && filters.room !== "ALL") {
        query = query.eq("room", filters.room);
      }
      const s = (filters?.search || "").trim().replace(/[%_,()]/g, "");
      if (s && includeFinancials) {
        query = query.or(
          `display_name.ilike.%${s}%,email.ilike.%${s}%,student_no.ilike.%${s}%,room.ilike.%${s}%`
        );
      }
      const start = (options!.page! - 1) * options!.pageSize!;
      const end = start + options!.pageSize! - 1;
      const { data, count, error } = await query
        .order("display_name", { ascending: true })
        .order("id", { ascending: true })
        .range(start, end);
      if (error) {
        handleSupabaseError(error);
      }
      const totalCount = count || 0;
      const items: ResidentRecord[] = (data || []).map((row: any) => {
        const u = includeFinancials
          ? row
          : (Array.isArray(row.resident) ? row.resident[0] : row.resident) || {};
        return {
          id: row.id,
          residentId: row.resident_id || "",
          termId: row.term_id,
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
          feeBalances: includeFinancials ? row.fee_balances || {} : {},
          totalBase: includeFinancials ? Number(row.total_base || 0) : 0,
          paid: includeFinancials ? Number(row.paid || 0) : 0,
          waived: includeFinancials ? Number(row.waived || 0) : 0,
          bal: includeFinancials ? Number(row.bal || 0) : 0,
          isFullyPaid: includeFinancials ? Boolean(row.is_fully_paid) : true,
          college: u.college || "",
          program: u.degree_program || "",
          ceFullName: u.display_name_fl || "",
          ledgerId: row.id
        } as ResidentRecord;
      });
      return {
        items,
        totalCount,
        page: options!.page!,
        pageSize: options!.pageSize!,
        totalPages: Math.ceil(totalCount / options!.pageSize!)
      };
    }
    const accKey = `view:reservations_summary:${scopeSuffix}:${includeFinancials ? "fin" : "lite"}`;

    if (bypassCache && includeFinancials) {
      await sb.rpc("refresh_reservations_summary_mv");
    }

    const rows = await cachedQuery(
      accKey,
      () => {
        if (includeFinancials) {
          return fetchAllSupabaseRows(() => {
            let query = sb.rpc("get_reservations_summary", {
              p_term_id: termScope ?? null,
              p_resident_id: resScope ?? null
            });
            if (filters?.room && filters.room !== "ALL") {
              query = query.eq("room", filters.room);
            }
            return query;
          });
        }
        return fetchAllSupabaseRows(() => {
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
          if (filters?.room && filters.room !== "ALL") {
            query = query.eq("room", filters.room);
          }
          return query.order("created_at", { ascending: true }).order("id", { ascending: true });
        });
      },
      { bypassCache }
    );

    let currentUserId: string | null = null;
    if (auth.isResident && auth.user) {
      currentUserId = auth.userId;
    }

    const targetAccounts = currentUserId
      ? rows.filter((a: any) => a.resident_id === currentUserId)
      : rows;

    const result = targetAccounts
      .map((row: any) => {
        const u = includeFinancials
          ? row
          : (Array.isArray(row.resident) ? row.resident[0] : row.resident) || {};
        const totalBase = includeFinancials ? Number(row.total_base || 0) : 0;
        const paid = includeFinancials ? Number(row.paid || 0) : 0;
        const waived = includeFinancials ? Number(row.waived || 0) : 0;
        const bal = includeFinancials ? Number(row.bal || 0) : 0;
        const feeBalances = includeFinancials ? row.fee_balances || {} : {};

        return {
          id: row.id,
          residentId: row.resident_id || "",
          termId: row.term_id,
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
          feeBalances,
          totalBase,
          paid,
          waived,
          bal,
          isFullyPaid: includeFinancials ? Boolean(row.is_fully_paid) : true,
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

    const [accRes, journalGroups, currRes] = await Promise.all([
      userRow
        ? supabase.from("reservations").select("*").eq("resident_id", userRow.id)
        : Promise.resolve({ data: [], error: null }),
      userRow?.id
        ? fetchAllSupabaseRows(() =>
            sb
              .from("journal_groups")
              .select(
                "*, journal!inner(id, group_id, fee_code, value), acknowledgment_receipts(id, group_id, date_issued, receipt_url), creator:users!creator_id(id, email, display_name), resident:users!resident_id(id, email, display_name, student_no)"
              )
              .eq("resident_id", userRow.id)
              .order("created_at", { ascending: true })
              .order("id", { ascending: true })
          )
        : Promise.resolve([]),
      supabase
        .from("registrations")
        .select("*")
        .eq("email", email)
        .eq("term_id", activeTerm)
        .order("timestamp", { ascending: false })
        .limit(1)
        .maybeSingle()
    ]);
    if (accRes.error) {
      handleSupabaseError(accRes.error);
    }
    if (currRes.error) {
      handleSupabaseError(currRes.error);
    }

    const currentUser = userRow || null;
    const userAccounts: any[] = accRes.data || [];
    const currEntryData = currRes.data;

    const journalList: any[] = [];
    const receiptMap = new Map<string, any>();
    for (const g of journalGroups || []) {
      const { journal: groupItems, acknowledgment_receipts: rawReceipts, ...groupFields } = g;
      const receiptRow = Array.isArray(rawReceipts) ? rawReceipts[0] : rawReceipts;
      if (receiptRow && receiptRow.group_id) {
        receiptMap.set(receiptRow.group_id, receiptRow);
      }
      for (const item of groupItems || []) {
        journalList.push({
          ...groupFields,
          id: item.id,
          group_id: item.group_id,
          fee_code: item.fee_code,
          value: item.value
        });
      }
    }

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
        creatorEmail: j.creator?.email || "",
        creatorName: j.creator?.display_name || "",
        residentName: j.resident?.display_name || "",
        residentEmail: j.resident?.email || "",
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
      accounts: userAccounts.map((a: any) => ({
        id: a.id || "",
        residentId: currentUser?.id || a.resident_id || "",
        ledgerId: a.id || "",
        email: currentUser?.email || "",
        termId: a.term_id,
        room: a.room || "",
        bed: a.bed || "",
        checkInDate: a.check_in_date || "",
        name: currentUser?.display_name || "",
        stno: currentUser?.student_no || "",
        ceRefNo: a.ce_ref_no || "",
        ceIssued: a.ce_issued || "",
        ceLink:
          (a.ce_link || "").trim() ||
          (a.ce_issued && a.ce_ref_no ? `/clearance/${a.ce_ref_no}` : ""),
        college,
        program,
        type: (a.type || "").trim().toUpperCase()
      })),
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
      transactions: sortedTransactions.reverse()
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

  async fetchUsers(
    bypassCache = false,
    filters?: UserFilters,
    options?: PaginationOptions
  ): Promise<UserRecord[] | PaginatedResponse<UserRecord>> {
    if (!supabase) {
      return options?.page && options?.pageSize
        ? {
            items: [],
            totalCount: 0,
            page: options.page,
            pageSize: options.pageSize,
            totalPages: 0
          }
        : [];
    }
    const sb = supabase;
    const viewName = auth.isResident ? "resident_directory" : "users_view";

    if (options?.page && options?.pageSize) {
      let query = sb.from(viewName).select("*", { count: "exact" });
      const s = (filters?.search || "").trim().replace(/[%_,()]/g, "");
      if (s) {
        query = query.or(`display_name.ilike.%${s}%,email.ilike.%${s}%,student_no.ilike.%${s}%`);
      }
      if (filters?.college && filters.college !== "ALL") {
        query = query.ilike("college", `%${filters.college}%`);
      }
      if (filters?.program && filters.program !== "ALL") {
        query = query.ilike("degree_program", `%${filters.program}%`);
      }
      if (filters?.tag && filters.tag !== "ALL") {
        query = query.contains("tags", [filters.tag]);
      }
      const start = (options.page - 1) * options.pageSize;
      const end = start + options.pageSize - 1;
      const { data, count, error } = await query
        .order("display_name", { ascending: true })
        .order("id", { ascending: true })
        .range(start, end);
      if (error) {
        handleSupabaseError(error);
      }
      const totalCount = count || 0;
      return {
        items: (data || []).map(mapDbUserToUserRecord),
        totalCount,
        page: options.page,
        pageSize: options.pageSize,
        totalPages: Math.ceil(totalCount / options.pageSize)
      };
    }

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
