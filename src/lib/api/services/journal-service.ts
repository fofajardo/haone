import {
  FeeCode,
  type JournalItemRecord,
  type JournalRecord,
  type PaginatedResponse,
  type PaginationOptions
} from "$lib/types";
import { auth } from "$state/auth.svelte";
import { parseCSVAmount } from "$utils/math";
import { cleanPaymentReferences, getLocalDateString, isUuid, parseDbDate } from "$utils/parsers";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";

export interface JournalFilters {
  term?: number | string | null;
  type?: string;
  mop?: string;
  accountId?: string;
}

function applyFilters(query: any, filters?: JournalFilters) {
  if (filters?.term) {
    query = query.eq("term_id", filters.term);
  }
  if (filters?.type) {
    query = query.eq("type", filters.type);
  }
  if (filters?.mop) {
    query = query.eq("fund_account_id", filters.mop);
  }
  if (filters?.accountId) {
    query = query.or(`resident_id.eq.${filters.accountId},creator_id.eq.${filters.accountId}`);
  }
  return query;
}

export function buildJournalInsertPayload(
  data: Partial<JournalRecord>,
  creatorId: string | null,
  accountId: string | null
): { groupRow: Record<string, any>; itemRows: Record<string, any>[] } {
  const groupId = data.id && isUuid(data.id) ? data.id : crypto.randomUUID();
  const groupRow = {
    id: groupId,
    date: parseDbDate(data.date) || getLocalDateString(),
    creator_id: creatorId && isUuid(creatorId) ? creatorId : null,
    resident_id: accountId && isUuid(accountId) ? accountId : null,
    fund_account_id: data.mop && isUuid(data.mop) ? data.mop : null,
    term_id: data.termId ?? null,
    type: data.type,
    notes: data.notes,
    notes_private: data.notesPrivate,
    payment_references: cleanPaymentReferences(data.paymentReferences),
    was_audited: data.wasAudited ?? false
  };

  const active = (data.items || []).filter((item) => item.value !== 0);
  const itemsToInsert = active.length > 0 ? active : [{ feeCode: FeeCode.WATER, value: 0 }];
  const itemRows = itemsToInsert.map((item) => ({
    id: item.id && isUuid(item.id) ? item.id : crypto.randomUUID(),
    group_id: groupId,
    fee_code: item.feeCode,
    value: item.value
  }));
  return { groupRow, itemRows };
}

export async function syncAcknowledgmentReceipt(
  groupId: string,
  data: Partial<JournalRecord>
): Promise<void> {
  if (!supabase || !groupId || !isUuid(groupId)) {
    return;
  }

  if (data.receipt === undefined) {
    return;
  }

  if (data.receipt === null || !data.accountId || !isUuid(data.accountId)) {
    const { error: delErr } = await supabase
      .from("acknowledgment_receipts")
      .delete()
      .eq("group_id", groupId);
    if (delErr) {
      handleSupabaseError(delErr);
    }
    return;
  }

  const rawRefNo = (data.receipt.id ?? "").trim();
  const rawDateIssued = parseDbDate(data.receipt.dateIssued || undefined);
  const rawReceiptUrl = (data.receipt.receiptUrl ?? "").trim();
  const storedReceiptUrl =
    rawReceiptUrl && !rawReceiptUrl.includes("/receipt/") ? rawReceiptUrl : null;

  const { data: existing, error: findErr } = await supabase
    .from("acknowledgment_receipts")
    .select("*")
    .eq("group_id", groupId)
    .maybeSingle();

  if (findErr) {
    handleSupabaseError(findErr);
  }

  if (existing) {
    const updPayload: Record<string, any> = {};
    if (isUuid(rawRefNo)) {
      updPayload.id = rawRefNo;
    }
    if (data.receipt.dateIssued !== undefined) {
      updPayload.date_issued = rawDateIssued;
    }
    if (data.receipt.receiptUrl !== undefined) {
      updPayload.receipt_url = storedReceiptUrl;
    }
    if (Object.keys(updPayload).length > 0) {
      const { error: uErr } = await supabase
        .from("acknowledgment_receipts")
        .update(updPayload)
        .eq("group_id", groupId);
      if (uErr) {
        handleSupabaseError(uErr);
      }
    }
  } else {
    const receiptId = isUuid(rawRefNo) ? rawRefNo : crypto.randomUUID();
    const { error: iErr } = await supabase.from("acknowledgment_receipts").insert({
      id: receiptId,
      group_id: groupId,
      date_issued: rawDateIssued,
      receipt_url: storedReceiptUrl
    });
    if (iErr) {
      handleSupabaseError(iErr);
    }
  }
}

export const journalService = {
  async fetchJournalEntries(
    filters?: JournalFilters,
    options?: PaginationOptions,
    bypassCache = false
  ): Promise<JournalRecord[] | PaginatedResponse<JournalRecord>> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;

    const isPaginated = !!(options?.page && options?.pageSize);

    const filterKey = filters ? JSON.stringify(filters) : "all";
    const [groups, itemRows, usersData, receipts] = await Promise.all([
      cachedQuery(
        `table:journal_groups:${filterKey}`,
        () =>
          fetchAllSupabaseRows(() =>
            applyFilters(sb.from("journal_groups").select("*"), filters)
              .order("created_at", { ascending: true })
              .order("id", { ascending: true })
          ),
        { bypassCache }
      ),
      cachedQuery(
        "table:journal:all",
        () =>
          fetchAllSupabaseRows(() =>
            sb
              .from("journal")
              .select("*")
              .order("created_at", { ascending: true })
              .order("id", { ascending: true })
          ),
        { bypassCache }
      ),
      cachedQuery(
        "table:users_view",
        () =>
          fetchAllSupabaseRows(() =>
            sb.from("users_view").select("*").order("id", { ascending: true })
          ),
        { bypassCache }
      ),
      cachedQuery(
        "table:acknowledgment_receipts:all",
        () => fetchAllSupabaseRows(() => sb.from("acknowledgment_receipts").select("*")),
        { bypassCache }
      )
    ]);

    const userMap = new Map<string, any>();
    (usersData || []).forEach((u: any) => {
      if (u.id) {
        userMap.set(u.id.toLowerCase().trim(), u);
      }
      if (u.email) {
        userMap.set(u.email.toLowerCase().trim(), u);
      }
    });

    const receiptMap = new Map<string, any>();
    (receipts || []).forEach((r: any) => {
      if (r.group_id) {
        receiptMap.set(r.group_id, r);
      }
    });

    const itemsByGroup = new Map<string, JournalItemRecord[]>();
    for (const row of itemRows) {
      const groupKey = row.group_id || row.id;
      const val = parseCSVAmount(row.value);
      const code = String(row.fee_code) as FeeCode;
      const list = itemsByGroup.get(groupKey) || [];
      const existingItem = list.find((item) => item.feeCode === code);
      if (existingItem) {
        existingItem.value += val;
      } else {
        list.push({ id: row.id, groupId: groupKey, feeCode: code, value: val });
      }
      itemsByGroup.set(groupKey, list);
    }

    const allItems: JournalRecord[] = [];

    for (const group of groups) {
      const groupKey = group.id;
      const items = itemsByGroup.get(groupKey) || [];
      const amount = items.reduce((sum, item) => sum + item.value, 0);

      const accountId = (group.resident_id || "").toLowerCase().trim();
      const creatorId = (group.creator_id || "").toLowerCase().trim();
      const accountUser = userMap.get(accountId);
      const creatorUser = userMap.get(creatorId);
      const receiptRow = group.resident_id ? receiptMap.get(groupKey) : undefined;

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

      allItems.push({
        id: groupKey,
        items,
        receipt,
        date: group.date,
        creator: creatorUser?.email || "",
        account: accountUser?.email || "",
        amount,
        mop: group.fund_account_id || "",
        termId: group.term_id ?? null,
        type: group.type || "",
        notes: group.notes || "",
        notesPrivate: group.notes_private || "",
        paymentReferences: group.payment_references ?? null,
        creatorName: creatorUser?.display_name || "",
        name: accountUser?.display_name || "",
        stno: accountUser?.student_no || "",
        wasAudited: group.was_audited || false,
        creatorId: group.creator_id || undefined,
        accountId: group.resident_id || undefined
      });
    }

    if (auth.isResident) {
      for (const item of allItems) {
        item.notesPrivate = "";
        if (item.receipt) {
          item.receipt.receiptUrl = "";
        }
      }
    }

    if (isPaginated) {
      const count = allItems.length;
      const start = (options!.page! - 1) * options!.pageSize!;
      const end = start + options!.pageSize!;
      const items = allItems.slice(start, end);
      return {
        items,
        totalCount: count,
        page: options!.page!,
        pageSize: options!.pageSize!,
        totalPages: Math.ceil(count / options!.pageSize!)
      };
    }

    return allItems;
  },

  async addJournalEntry(data: Partial<JournalRecord>): Promise<void> {
    if (!supabase) {
      return;
    }

    let creatorId = data.creatorId;
    if (!creatorId && data.creator) {
      if (isUuid(data.creator)) {
        creatorId = data.creator;
      } else {
        const { data: u } = await supabase
          .from("users_view")
          .select("id")
          .ilike("email", data.creator.trim())
          .maybeSingle();
        if (u?.id) {
          creatorId = u.id;
        }
      }
    }

    let accountId = data.accountId;
    if (!accountId && data.account) {
      if (isUuid(data.account)) {
        accountId = data.account;
      } else {
        const { data: u } = await supabase
          .from("users_view")
          .select("id")
          .or(`email.ilike.${data.account.trim()},student_no.ilike.${data.account.trim()}`)
          .maybeSingle();
        if (u?.id) {
          accountId = u.id;
        }
      }
    }

    const { groupRow, itemRows } = buildJournalInsertPayload(
      data,
      creatorId || null,
      accountId || null
    );

    const { error: groupErr } = await supabase.from("journal_groups").insert(groupRow);
    if (groupErr) {
      handleSupabaseError(groupErr);
    }

    const { error: itemErr } = await supabase.from("journal").insert(itemRows);
    if (itemErr) {
      await supabase.from("journal_groups").delete().eq("id", groupRow.id);
      handleSupabaseError(itemErr);
    }

    await syncAcknowledgmentReceipt(groupRow.id, data);
  },

  async updateJournalEntry(id: string, data: Partial<JournalRecord>): Promise<void> {
    if (!supabase) {
      return;
    }

    let targetGroupId = id;
    const { data: groupCheck, error: gFindErr } = await supabase
      .from("journal_groups")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (gFindErr) {
      handleSupabaseError(gFindErr);
    }

    if (!groupCheck) {
      const { data: itemCheck, error: iFindErr } = await supabase
        .from("journal")
        .select("group_id")
        .eq("id", id)
        .maybeSingle();
      if (iFindErr) {
        handleSupabaseError(iFindErr);
      }
      assertSupabaseFound(itemCheck ? [itemCheck] : [], "Journal entry not found");
      targetGroupId = itemCheck!.group_id;
    }

    await syncAcknowledgmentReceipt(targetGroupId, data);

    const payload: Record<string, any> = {};
    if (data.date !== undefined) {
      payload.date = parseDbDate(data.date);
    }
    if (data.creatorId !== undefined || data.creator !== undefined) {
      let cId = data.creatorId;
      if (!cId && data.creator) {
        if (isUuid(data.creator)) {
          cId = data.creator;
        } else {
          const { data: u } = await supabase
            .from("users_view")
            .select("id")
            .ilike("email", data.creator.trim())
            .maybeSingle();
          if (u?.id) {
            cId = u.id;
          }
        }
      }
      payload.creator_id = cId && isUuid(cId) ? cId : null;
    }
    if (data.accountId !== undefined || data.account !== undefined) {
      let aId = data.accountId;
      if (!aId && data.account) {
        if (isUuid(data.account)) {
          aId = data.account;
        } else {
          const { data: u } = await supabase
            .from("users_view")
            .select("id")
            .or(`email.ilike.${data.account.trim()},student_no.ilike.${data.account.trim()}`)
            .maybeSingle();
          if (u?.id) {
            aId = u.id;
          }
        }
      }
      payload.resident_id = aId && isUuid(aId) ? aId : null;
    }
    if (data.mop !== undefined) {
      payload.fund_account_id = data.mop && isUuid(data.mop) ? data.mop : null;
    }
    if (data.termId !== undefined) {
      payload.term_id = data.termId ?? null;
    }
    if (data.type !== undefined) {
      payload.type = data.type;
    }
    if (data.notes !== undefined) {
      payload.notes = data.notes;
    }
    if (data.notesPrivate !== undefined) {
      payload.notes_private = data.notesPrivate;
    }
    if (data.paymentReferences !== undefined) {
      payload.payment_references = cleanPaymentReferences(data.paymentReferences);
    }
    if (data.wasAudited !== undefined) {
      payload.was_audited = data.wasAudited;
    }

    if (Object.keys(payload).length > 0) {
      const { error: updErr } = await supabase
        .from("journal_groups")
        .update(payload)
        .eq("id", targetGroupId);
      if (updErr) {
        handleSupabaseError(updErr);
      }
    }

    const hasFeeUpdates = data.items !== undefined;
    if (!hasFeeUpdates) {
      return;
    }

    const { data: existingRows, error: rowsErr } = await supabase
      .from("journal")
      .select("*")
      .eq("group_id", targetGroupId);
    if (rowsErr) {
      handleSupabaseError(rowsErr);
    }

    const rawDesired = (data.items || []).filter((item) => item.value !== 0);
    const desired =
      rawDesired.length > 0
        ? rawDesired.map((item) => ({ code: item.feeCode, val: item.value }))
        : [{ code: FeeCode.WATER, val: 0 }];

    const desiredCodes = new Set(desired.map((d) => d.code));
    const existingByCode = new Map<FeeCode, any>();
    for (const r of existingRows || []) {
      existingByCode.set(String(r.fee_code), r);
    }

    const idsToDelete = (existingRows || [])
      .filter((r) => !desiredCodes.has(String(r.fee_code)))
      .map((r) => r.id);

    for (const item of desired) {
      const match = existingByCode.get(item.code);
      if (match) {
        const { error: uErr } = await supabase
          .from("journal")
          .update({
            fee_code: item.code,
            value: item.val
          })
          .eq("id", match.id);
        if (uErr) {
          handleSupabaseError(uErr);
        }
      } else {
        const { error: iErr } = await supabase.from("journal").insert({
          id: crypto.randomUUID(),
          group_id: targetGroupId,
          fee_code: item.code,
          value: item.val
        });
        if (iErr) {
          handleSupabaseError(iErr);
        }
      }
    }

    if (idsToDelete.length > 0) {
      const { error: dErr } = await supabase.from("journal").delete().in("id", idsToDelete);
      if (dErr) {
        handleSupabaseError(dErr);
      }
    }
  },

  async deleteJournalEntry(id: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("journal_groups")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Journal entry not found");
  },

  async batchAuditEntries(ids: string[]): Promise<void> {
    if (!supabase) {
      return;
    }
    const validIds = ids.filter((id) => isUuid(id));
    if (validIds.length === 0) {
      return;
    }
    const { error } = await supabase
      .from("journal_groups")
      .update({ was_audited: true })
      .in("id", validIds);
    if (error) {
      handleSupabaseError(error);
    }
  }
};
