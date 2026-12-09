import {
  FeeCode,
  type JournalEntryInput,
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
  fundAccountId?: string;
  residentId?: string;
  search?: string;
}

function applyFilters(query: any, filters?: JournalFilters) {
  if (filters?.term) {
    query = query.eq("term_id", filters.term);
  }
  if (filters?.type && filters.type !== "ALL") {
    query = query.eq("type", filters.type);
  }
  if (filters?.fundAccountId && filters.fundAccountId !== "ALL") {
    query = query.eq("fund_account_id", filters.fundAccountId);
  }
  if (filters?.residentId) {
    query = query.eq("resident_id", filters.residentId);
  }
  const s = (filters?.search || "").trim().replace(/[%_,()]/g, "");
  if (s) {
    query = query.or(`notes.ilike.%${s}%,type.ilike.%${s}%`);
  }
  return query;
}

export function buildJournalInsertPayload(
  data: JournalEntryInput,
  creatorId: string | null,
  residentId: string | null
): { groupRow: Record<string, any>; itemRows: Record<string, any>[] } {
  const groupId = data.id && isUuid(data.id) ? data.id : crypto.randomUUID();
  const groupRow = {
    id: groupId,
    date: parseDbDate(data.date) || getLocalDateString(),
    creator_id: creatorId && isUuid(creatorId) ? creatorId : null,
    resident_id: residentId && isUuid(residentId) ? residentId : null,
    fund_account_id: data.fundAccountId && isUuid(data.fundAccountId) ? data.fundAccountId : null,
    term_id: data.termId ?? null,
    type: data.type,
    notes: data.notes,
    notes_private: data.notesPrivate,
    payment_references: cleanPaymentReferences(data.paymentReferences),
    auditor_id: data.auditorId && isUuid(data.auditorId) ? data.auditorId : null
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

export function buildReceiptRpcPayload(receipt: JournalRecord["receipt"] | undefined) {
  if (receipt === undefined) {
    return { p_receipt: null, p_clear_receipt: false };
  }
  if (receipt === null) {
    return { p_receipt: null, p_clear_receipt: true };
  }
  const rawRefNo = (receipt.id ?? "").trim();
  const rawReceiptUrl = (receipt.receiptUrl ?? "").trim();
  const storedReceiptUrl =
    rawReceiptUrl && !rawReceiptUrl.includes("/receipt/") ? rawReceiptUrl : null;

  const out: Record<string, any> = {};
  if (isUuid(rawRefNo)) {
    out.id = rawRefNo;
  }
  if (receipt.dateIssued !== undefined) {
    out.date_issued = parseDbDate(receipt.dateIssued || undefined);
  }
  if (receipt.receiptUrl !== undefined) {
    out.receipt_url = storedReceiptUrl;
  }
  return { p_receipt: out, p_clear_receipt: false };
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
    const groups = await cachedQuery(
      `table:journal_groups:${filterKey}`,
      () =>
        fetchAllSupabaseRows(() =>
          applyFilters(
            sb
              .from("journal_groups")
              .select(
                "*, journal(id, group_id, fee_code, value), acknowledgment_receipts(id, group_id, date_issued, receipt_url), creator:users!creator_id(id, email, display_name), resident:users!resident_id(id, email, display_name, student_no)"
              ),
            filters
          )
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
        ),
      { bypassCache }
    );

    const allItems: JournalRecord[] = [];

    for (const group of groups) {
      const groupKey = group.id;
      const items: JournalItemRecord[] = [];
      for (const row of group.journal || []) {
        const val = parseCSVAmount(row.value);
        const code = String(row.fee_code) as FeeCode;
        const existingItem = items.find((item) => item.feeCode === code);
        if (existingItem) {
          existingItem.value += val;
        } else {
          items.push({ id: row.id, groupId: groupKey, feeCode: code, value: val });
        }
      }
      const amount = items.reduce((sum, item) => sum + item.value, 0);

      const creatorUser = Array.isArray(group.creator) ? group.creator[0] : group.creator;
      const accountUser = Array.isArray(group.resident) ? group.resident[0] : group.resident;
      const rawReceipt = Array.isArray(group.acknowledgment_receipts)
        ? group.acknowledgment_receipts[0]
        : group.acknowledgment_receipts;
      const receiptRow = group.resident_id ? rawReceipt : undefined;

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
        creatorEmail: creatorUser?.email || "",
        residentEmail: accountUser?.email || "",
        amount,
        fundAccountId: group.fund_account_id || "",
        termId: group.term_id ?? null,
        type: group.type || "",
        notes: group.notes || "",
        notesPrivate: group.notes_private || "",
        paymentReferences: group.payment_references ?? null,
        creatorName: creatorUser?.display_name || "",
        residentName: accountUser?.display_name || "",
        residentStudentNo: accountUser?.student_no || "",
        auditorId: group.auditor_id ?? null,
        creatorId: group.creator_id || undefined,
        residentId: group.resident_id || undefined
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

  async fetchJournalEntryById(id: string, bypassCache = false): Promise<JournalRecord | null> {
    if (!supabase || !isUuid(id)) {
      return null;
    }
    const sb = supabase;
    const group = await cachedQuery(
      `table:journal_groups:${id}`,
      async () => {
        const { data, error } = await sb
          .from("journal_groups")
          .select(
            "*, journal(id, group_id, fee_code, value), acknowledgment_receipts(id, group_id, date_issued, receipt_url), creator:users!creator_id(id, email, display_name, student_no), account:users!resident_id(id, email, display_name, student_no)"
          )
          .eq("id", id)
          .maybeSingle();
        if (error) {
          handleSupabaseError(error);
        }
        return data;
      },
      { bypassCache }
    );
    if (!group) {
      return null;
    }

    const creatorUser = Array.isArray(group.creator) ? group.creator[0] : group.creator;
    const accountUser = Array.isArray(group.account) ? group.account[0] : group.account;
    const items = (group.journal || []).map((item: any) => ({
      id: item.id,
      groupId: group.id,
      feeCode: item.fee_code,
      value: Number(item.value) || 0
    }));
    const amount = items.reduce((sum: number, item: any) => sum + item.value, 0);
    const receiptRow = Array.isArray(group.acknowledgment_receipts)
      ? group.acknowledgment_receipts[0]
      : group.acknowledgment_receipts;
    const receipt = receiptRow
      ? {
          id: receiptRow.id,
          groupId: group.id,
          dateIssued: receiptRow.date_issued || null,
          receiptUrl: auth.isResident ? "" : receiptRow.receipt_url || null
        }
      : null;

    return {
      id: group.id,
      items,
      receipt,
      date: group.date,
      creatorEmail: creatorUser?.email || "",
      residentEmail: accountUser?.email || "",
      amount,
      fundAccountId: group.fund_account_id || "",
      termId: group.term_id ?? null,
      type: group.type || "",
      notes: group.notes || "",
      notesPrivate: auth.isResident ? "" : group.notes_private || "",
      paymentReferences: group.payment_references ?? null,
      creatorName: creatorUser?.display_name || "",
      residentName: accountUser?.display_name || "",
      residentStudentNo: accountUser?.student_no || "",
      auditorId: group.auditor_id ?? null,
      creatorId: group.creator_id || undefined,
      residentId: group.resident_id || undefined
    };
  },

  async addJournalEntry(data: JournalEntryInput): Promise<void> {
    if (!supabase) {
      return;
    }

    const { groupRow, itemRows } = buildJournalInsertPayload(
      data,
      data.creatorId || null,
      data.residentId || null
    );
    const { p_receipt, p_clear_receipt } = buildReceiptRpcPayload(data.receipt);

    const { error } = await supabase.rpc("save_journal_entry", {
      p_group: groupRow,
      p_items: itemRows,
      p_receipt,
      p_clear_receipt
    });
    if (error) {
      handleSupabaseError(error);
    }
  },

  async updateJournalEntry(id: string, data: JournalEntryInput): Promise<void> {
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

    const payload: Record<string, any> = {};
    if (data.date !== undefined) {
      payload.date = parseDbDate(data.date);
    }
    if (data.creatorId !== undefined) {
      payload.creator_id = data.creatorId && isUuid(data.creatorId) ? data.creatorId : null;
    }
    if (data.residentId !== undefined) {
      payload.resident_id = data.residentId && isUuid(data.residentId) ? data.residentId : null;
    }
    if (data.fundAccountId !== undefined) {
      payload.fund_account_id =
        data.fundAccountId && isUuid(data.fundAccountId) ? data.fundAccountId : null;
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
    if (data.auditorId !== undefined) {
      payload.auditor_id = data.auditorId && isUuid(data.auditorId) ? data.auditorId : null;
    }

    const { p_receipt, p_clear_receipt } = buildReceiptRpcPayload(data.receipt);

    let pItems: Record<string, any>[] | null = null;
    if (data.items !== undefined) {
      const active = (data.items || []).filter((item) => item.value !== 0);
      const desired = active.length > 0 ? active : [{ feeCode: FeeCode.WATER, value: 0 }];
      pItems = desired.map((item) => ({
        id: item.id && isUuid(item.id) ? item.id : crypto.randomUUID(),
        fee_code: item.feeCode,
        value: item.value
      }));
    }

    const { error } = await supabase.rpc("save_journal_entry", {
      p_group: { id: targetGroupId, ...payload },
      p_items: pItems,
      p_receipt,
      p_clear_receipt
    });
    if (error) {
      handleSupabaseError(error);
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
    const auditorId = auth.userId && isUuid(auth.userId) ? auth.userId : null;
    if (!auditorId) {
      throw new Error("Unable to determine signed-in auditor ID.");
    }
    const { error } = await supabase
      .from("journal_groups")
      .update({ auditor_id: auditorId })
      .in("id", validIds);
    if (error) {
      handleSupabaseError(error);
    }
  }
};
