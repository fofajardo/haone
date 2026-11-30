import { cachedQuery, handleSupabaseError, supabase } from "$api/services/common";
import type { FundAccountRecord, FundAccountStatus } from "$lib/types";

function mapRow(row: any): FundAccountRecord {
  return {
    id: String(row.id),
    code: String(row.code || ""),
    label: String(row.label || ""),
    shortLabel: String(row.short_label || row.label || ""),
    handlerId: row.handler_id ? String(row.handler_id) : null,
    accountNumber: row.account_number ?? null,
    notes: row.notes ?? null,
    qrContents: row.qr_contents ?? null,
    status: (row.status || "ACTIVE") as FundAccountStatus,
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    updatedBy: row.updated_by ? String(row.updated_by) : null
  };
}

export const fundAccountService = {
  async getFundAccounts(bypassCache = false): Promise<FundAccountRecord[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    return cachedQuery(
      "table:fund_accounts",
      async () => {
        const { data, error } = await sb
          .from("fund_accounts")
          .select("*")
          .order("sort_order", { ascending: true })
          .order("label", { ascending: true });

        if (error) {
          handleSupabaseError(error);
        }

        return (data || []).map(mapRow);
      },
      { bypassCache, ttlMs: 60_000 }
    );
  },

  async upsertFundAccount(
    account: Partial<FundAccountRecord> & {
      code: string;
      label: string;
      shortLabel: string;
    },
    updatedBy?: string | null
  ): Promise<FundAccountRecord> {
    if (!supabase) {
      throw new Error("Supabase client not initialized");
    }

    const payload: Record<string, any> = {
      code: account.code.trim().toUpperCase(),
      label: account.label.trim(),
      short_label: account.shortLabel.trim(),
      handler_id: account.handlerId ?? null,
      account_number: account.accountNumber ?? null,
      notes: account.notes ?? null,
      qr_contents: account.qrContents ?? null,
      status: account.status ?? "ACTIVE",
      sort_order: account.sortOrder ?? 0,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy ?? account.updatedBy ?? null
    };

    if (account.id) {
      payload.id = account.id;
    }

    const { data, error } = await supabase
      .from("fund_accounts")
      .upsert(payload, { onConflict: "id" })
      .select()
      .single();

    if (error) {
      handleSupabaseError(error);
    }

    return mapRow(data);
  },

  async deleteFundAccount(id: string): Promise<void> {
    if (!supabase) {
      throw new Error("Supabase client not initialized");
    }

    const { error } = await supabase.from("fund_accounts").delete().eq("id", id);

    if (error) {
      handleSupabaseError(error);
    }
  }
};
