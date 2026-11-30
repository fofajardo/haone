import type { ConstantRecord } from "$lib/types";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";

export const constantsService = {
  async fetchConstants(bypassCache = false): Promise<ConstantRecord[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    return cachedQuery(
      "table:constants:all",
      async () => {
        const data = await fetchAllSupabaseRows(() =>
          sb.from("constants").select("*").order("key", { ascending: true })
        );
        return data.map((c: any) => ({
          key: c.key,
          value: c.value,
          description: c.description || "",
          raw: [c.key, c.value, c.description || ""]
        }));
      },
      { bypassCache, ttlMs: 60_000 }
    );
  },

  async fetchConstantByKey(key: string, bypassCache = false): Promise<string | null> {
    if (!supabase) {
      return null;
    }
    const sb = supabase;
    return cachedQuery(
      `table:constants:${key}`,
      async () => {
        const { data, error } = await sb
          .from("constants")
          .select("value")
          .eq("key", key)
          .maybeSingle();
        if (error) {
          handleSupabaseError(error);
        }
        return data?.value ?? null;
      },
      { bypassCache, ttlMs: 60_000 }
    );
  },

  async addConstant(key: string, value: string, description = ""): Promise<void> {
    if (!supabase) {
      return;
    }
    const { error } = await supabase.from("constants").insert({ key, value, description });
    if (error) {
      handleSupabaseError(error);
    }
  },

  async updateConstant(key: string, value: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("constants")
      .update({ value })
      .eq("key", key)
      .select("key");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, `Constant "${key}" not found`);
  },

  async batchUpdateConstants(updates: { range: string; values: any[][] }[]): Promise<void> {
    if (!supabase) {
      return;
    }
    const all = await this.fetchConstants();
    for (const u of updates) {
      const m = u.range.match(/(\d+)/);
      if (!m) {
        continue;
      }
      const key = all[parseInt(m[1]) - 2]?.key;
      if (!key) {
        continue;
      }
      const { error } = await supabase
        .from("constants")
        .update({ value: String(u.values[0]?.[0] ?? "") })
        .eq("key", key);
      if (error) {
        handleSupabaseError(error);
      }
    }
  }
};
