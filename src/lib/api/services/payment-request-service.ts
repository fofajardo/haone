import type {
  JournalRecord,
  PaginatedResponse,
  PaginationOptions,
  PaymentRequestRecord
} from "$lib/types";
import { PaymentRequestStatus } from "$lib/types";
import { isUuid, parseDbUuid } from "$utils/parsers";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";
import { buildJournalInsertPayload, syncAcknowledgmentReceipt } from "./journal-service";

function emptyResult(
  options?: PaginationOptions
): PaymentRequestRecord[] | PaginatedResponse<PaymentRequestRecord> {
  if (options?.page && options?.pageSize) {
    return {
      items: [],
      totalCount: 0,
      page: options.page,
      pageSize: options.pageSize,
      totalPages: 0
    };
  }
  return [];
}

export const paymentRequestService = {
  async fetchPaymentRequests(
    residentId?: string,
    options?: PaginationOptions,
    bypassCache = false
  ): Promise<PaymentRequestRecord[] | PaginatedResponse<PaymentRequestRecord>> {
    if (!supabase) {
      return [];
    }

    if (residentId && !isUuid(residentId)) {
      return emptyResult(options);
    }

    const isPaginated = !!(options?.page && options?.pageSize);
    let data: any[] = [];
    let count = 0;

    if (isPaginated) {
      let query = supabase.from("payment_requests").select("*", { count: "exact" });
      if (residentId) {
        query = query.eq("resident_id", residentId);
      }
      query = query.order("created_at", { ascending: true }).order("id", { ascending: true });
      const start = (options!.page! - 1) * options!.pageSize!;
      const end = start + options!.pageSize! - 1;
      const { data: rows, count: total, error } = await query.range(start, end);
      if (error) {
        handleSupabaseError(error);
      }
      data = rows || [];
      count = total || 0;
    } else {
      const sb = supabase;
      data = await cachedQuery(
        `table:payment_requests:${residentId || "all"}`,
        () =>
          fetchAllSupabaseRows(() => {
            let query = sb.from("payment_requests").select("*");
            if (residentId) {
              query = query.eq("resident_id", residentId);
            }
            return query.order("created_at", { ascending: true }).order("id", { ascending: true });
          }),
        { bypassCache }
      );
    }

    const sbForUsers = supabase;
    const usersData = await cachedQuery(
      "table:users_view",
      () =>
        fetchAllSupabaseRows(() =>
          sbForUsers.from("users_view").select("*").order("id", { ascending: true })
        ),
      { bypassCache }
    );

    const userMap = new Map<string, string>();
    (usersData || []).forEach((u: any) => {
      if (u.id) {
        userMap.set(u.id, u.display_name || "");
      }
    });

    const items: PaymentRequestRecord[] = data.map((row: any) => {
      const rawItems = Array.isArray(row.items) ? row.items : [];
      const mappedItems = rawItems
        .map((it: any) => ({
          feeCode: String(it.fee_code ?? it.feeCode ?? ""),
          value: Number(it.value ?? 0)
        }))
        .filter((it: any) => Boolean(it.feeCode) && it.value !== 0);

      return {
        id: row.id,
        residentId: row.resident_id,
        date: row.date,
        items: mappedItems,
        amount: mappedItems.reduce((sum: number, it: { value: number }) => sum + it.value, 0),
        mop: row.fund_account_id || "",
        type: row.type || "",
        proofLink: row.proof_link || "",
        status: (row.status || PaymentRequestStatus.PENDING).trim().toUpperCase(),
        notes: row.notes || "",
        statusReason: row.status_reason || "",
        name: userMap.get(row.resident_id) || "",
        raw: row
      };
    });

    if (isPaginated) {
      return {
        items,
        totalCount: count,
        page: options!.page!,
        pageSize: options!.pageSize!,
        totalPages: Math.ceil(count / options!.pageSize!)
      };
    }

    return items;
  },

  async addPaymentRequest(data: Partial<PaymentRequestRecord>): Promise<void> {
    if (!supabase) {
      return;
    }
    const residentId = parseDbUuid(data.residentId);
    if (!residentId) {
      throw new Error("Invalid resident ID");
    }

    const jsonItems = (data.items || [])
      .filter((it) => Boolean(it.feeCode) && Number(it.value) !== 0)
      .map((it) => ({
        fee_code: it.feeCode,
        value: Number(it.value)
      }));

    const { error } = await supabase.from("payment_requests").insert({
      id: data.id || crypto.randomUUID(),
      resident_id: residentId,
      date: data.date,
      items: jsonItems,
      fund_account_id: data.mop && isUuid(data.mop) ? data.mop : null,
      type: data.type,
      proof_link: data.proofLink,
      status: data.status || PaymentRequestStatus.PENDING,
      notes: data.notes,
      status_reason: data.statusReason
    });
    if (error) {
      handleSupabaseError(error);
    }
  },

  async approvePaymentRequest(
    paymentId: string,
    journalData: Partial<JournalRecord>
  ): Promise<void> {
    if (!supabase) {
      return;
    }

    const { data: approved, error } = await supabase
      .from("payment_requests")
      .update({ status: PaymentRequestStatus.APPROVED })
      .eq("id", paymentId)
      .eq("status", PaymentRequestStatus.PENDING)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(approved, "Payment record not found or is no longer pending");

    const { groupRow, itemRows } = buildJournalInsertPayload(
      journalData,
      journalData.creatorId && isUuid(journalData.creatorId) ? journalData.creatorId : null,
      journalData.accountId && isUuid(journalData.accountId) ? journalData.accountId : null
    );

    const { error: gError } = await supabase.from("journal_groups").insert(groupRow);
    if (gError) {
      await supabase
        .from("payment_requests")
        .update({ status: PaymentRequestStatus.PENDING })
        .eq("id", paymentId);
      handleSupabaseError(gError);
    }

    const { error: jError } = await supabase.from("journal").insert(itemRows);
    if (jError) {
      await supabase.from("journal_groups").delete().eq("id", groupRow.id);
      await supabase
        .from("payment_requests")
        .update({ status: PaymentRequestStatus.PENDING })
        .eq("id", paymentId);
      handleSupabaseError(jError);
    }

    await syncAcknowledgmentReceipt(groupRow.id, journalData);
  },

  async declinePaymentRequest(paymentId: string, reason: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("payment_requests")
      .update({
        status: PaymentRequestStatus.DECLINED,
        status_reason: reason
      })
      .eq("id", paymentId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Payment record not found");
  },

  async cancelPaymentRequest(paymentId: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("payment_requests")
      .update({ status: PaymentRequestStatus.CANCELLED })
      .eq("id", paymentId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Payment request not found");
  }
};
