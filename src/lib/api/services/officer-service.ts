import type { OfficerRecord } from "$lib/types";
import { OfficerStatus } from "$lib/types";
import { auth } from "$state/auth.svelte";
import { isUuid, parseDbDate } from "$utils/parsers";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";
import { termService } from "./term-service";

function mapRow(row: any, user?: any): OfficerRecord {
  return {
    id: row.id,
    residentId: row.resident_id || "",
    position: row.position || "",
    name: row.name || user?.display_name || "",
    nickname: row.nickname || "",
    email: user?.email || "",
    fbLink: row.fb_link || "",
    termId: row.term_id ?? null,
    committee: row.committee || "",
    birthday: row.birthday || "",
    status: row.status || OfficerStatus.ACTIVE
  };
}

export const officerService = {
  async fetchOfficers(bypassCache = false): Promise<OfficerRecord[]> {
    if (!supabase) {
      return [];
    }

    if (auth.isResident) {
      const sb = supabase;
      return cachedQuery(
        "table:officers:resident",
        async () => {
          const active = await termService.getActiveTerm();
          const activeTerm = active ? String(active.termId) : "";

          const { data, error } = await sb
            .from("officers")
            .select(
              "id, resident_id, position, name, nickname, term_id, committee, status, created_at"
            )
            .eq("status", OfficerStatus.ACTIVE)
            .eq("term_id", activeTerm)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true });
          if (error) {
            handleSupabaseError(error);
          }
          return (data || [])
            .filter((row: any) => row.position)
            .map((row: any) => ({
              ...mapRow(row),
              email: "",
              fbLink: "",
              birthday: ""
            }));
        },
        { bypassCache }
      );
    }

    const sb = supabase;
    const [data, usersData] = await Promise.all([
      cachedQuery(
        "table:officers:all",
        () =>
          fetchAllSupabaseRows(() =>
            sb
              .from("officers")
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
      )
    ]);

    const userMap = new Map<string, any>();
    (usersData || []).forEach((u: any) => {
      if (u.id) {
        userMap.set(u.id, u);
      }
    });

    return data
      .filter((row: any) => row.resident_id)
      .map((row: any) => mapRow(row, userMap.get(row.resident_id)));
  },

  async addOfficer(data: Partial<OfficerRecord>): Promise<void> {
    if (!supabase) {
      return;
    }

    const { error } = await supabase.from("officers").insert({
      id: data.id || crypto.randomUUID(),
      resident_id: data.residentId,
      position: data.position,
      name: data.name,
      nickname: data.nickname,
      fb_link: data.fbLink,
      term_id: data.termId ?? null,
      committee: data.committee,
      birthday: parseDbDate(data.birthday),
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
    if (data.name !== undefined) {
      payload.name = data.name;
    }
    if (data.nickname !== undefined) {
      payload.nickname = data.nickname;
    }
    if (data.fbLink !== undefined) {
      payload.fb_link = data.fbLink;
    }
    if (data.termId !== undefined) {
      payload.term_id = data.termId ?? null;
    }
    if (data.committee !== undefined) {
      payload.committee = data.committee;
    }
    if (data.birthday !== undefined) {
      payload.birthday = parseDbDate(data.birthday);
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
