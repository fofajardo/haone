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
    const { error } = await supabase
      .from("journal_groups")
      .update({ was_audited: true })
      .in("id", validIds);
    if (error) {
      handleSupabaseError(error);
    }
  }
};
