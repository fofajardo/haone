import type { OfficerRecord } from "$lib/types";
import { OfficerStatus } from "$lib/types";
import { auth } from "$state/auth.svelte";
import { isUuid } from "$utils/parsers";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";
import { termService } from "./term-service";

function mapRow(row: any, user?: any): OfficerRecord {
  const meta = user?.metadata || {};
  return {
    id: row.id,
    residentId: row.resident_id || "",
    position: row.position || "",
    name: user?.display_name || row.name || "",
    nickname: meta.nickname || row.nickname || "",
    email: user?.email || "",
    fbLink: meta.fb_link || row.fb_link || "",
    termId: row.term_id ?? null,
    committee: row.committee || "",
    status: row.status || OfficerStatus.ACTIVE
  };
}

export const officerService = {
  async fetchOfficers(bypassCache = false, residentId?: string | null): Promise<OfficerRecord[]> {
    if (!supabase) {
      return [];
    }

    if (auth.isResident) {
      const sb = supabase;
      return cachedQuery(
        "table:officers:resident",
        async () => {
          const active = await termService.getActiveTerm();
          if (!active) {
            return [];
          }

          const { data, error } = await sb.rpc("get_public_officers", {
            p_term_id: active.termId
          });
          if (error) {
            handleSupabaseError(error);
          }
          return (data || [])
            .filter((row: any) => row.position)
            .map((row: any) => ({
              ...mapRow(row),
              email: ""
            }));
        },
        { bypassCache }
      );
    }

    const sb = supabase;
    const resScope = residentId && isUuid(residentId) ? residentId : null;
    const data = await cachedQuery(
      `table:officers:${resScope || "all"}`,
      () =>
        fetchAllSupabaseRows(() => {
          let query = sb
            .from("officers")
            .select("*, resident:users!resident_id(display_name, email, metadata)");
          if (resScope) {
            query = query.eq("resident_id", resScope);
          }
          return query.order("created_at", { ascending: true }).order("id", { ascending: true });
        }),
      { bypassCache }
    );

    return data
      .filter((row: any) => row.resident_id)
      .map((row: any) => {
        const residentUser = Array.isArray(row.resident) ? row.resident[0] : row.resident;
        return mapRow(row, residentUser);
      });
  },

  async addOfficer(data: Partial<OfficerRecord>): Promise<void> {
    if (!supabase) {
      return;
    }

    const { error } = await supabase.from("officers").insert({
      id: data.id || crypto.randomUUID(),
      resident_id: data.residentId,
      position: data.position,
      term_id: data.termId ?? null,
      committee: data.committee,
      status: data.status || OfficerStatus.ACTIVE
    });
    if (error) {
      handleSupabaseError(error);
    }
  },

  async updateOfficer(id: string, data: Partial<OfficerRecord>): Promise<void> {
    if (!supabase) {
      return;
    }
    const payload: Record<string, any> = {};
    if (data.residentId !== undefined && isUuid(data.residentId)) {
      payload.resident_id = data.residentId;
    }
    if (data.position !== undefined) {
      payload.position = data.position;
    }
    if (data.termId !== undefined) {
      payload.term_id = data.termId ?? null;
    }
    if (data.committee !== undefined) {
      payload.committee = data.committee;
    }
    if (data.status !== undefined) {
      payload.status = data.status;
    }

    const { data: updated, error } = await supabase
      .from("officers")
      .update(payload)
      .eq("id", id)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(updated, "Officer not found");
  },

  async deleteOfficer(id: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase.from("officers").delete().eq("id", id).select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Officer not found");
  }
};
