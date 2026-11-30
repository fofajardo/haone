import type { UserSettingsRecord } from "$lib/types";
import { isUuid } from "$utils/parsers";
import { cachedQuery, handleSupabaseError, supabase } from "./common";

export const settingsService = {
  async fetchUserSettings(
    residentId: string,
    bypassCache = false
  ): Promise<UserSettingsRecord | null> {
    if (!supabase) {
      return null;
    }
    if (!residentId || !isUuid(residentId)) {
      return null;
    }
    const sb = supabase;
    return cachedQuery(
      `table:user_settings:${residentId}`,
      async () => {
        const { data, error } = await sb
          .from("user_settings")
          .select("*")
          .eq("resident_id", residentId)
          .maybeSingle();

        if (error) {
          handleSupabaseError(error);
        }
        if (!data) {
          return null;
        }

        return {
          residentId: data.resident_id,
          isPublicAchievementList: data.is_public_achievement_list ?? true,
          residentNav: data.resident_nav || "home,finance,laundry",
          adminNav: data.admin_nav || "dashboard,history,residents",
          density: data.density || "default",
          typography: data.typography || "default",
          theme: data.theme || "system",
          isReducedMotion: data.is_reduced_motion ?? false,
          clockFormat: data.clock_format || "12h",
          calendarView: data.calendar_view || "week",
          raw: data
        };
      },
      { bypassCache, ttlMs: 60_000 }
    );
  },

  async updateUserSettings(residentId: string, data: Partial<UserSettingsRecord>): Promise<void> {
    if (!supabase) {
      return;
    }
    const payload: Record<string, any> = { resident_id: residentId };
    if (data.isPublicAchievementList !== undefined) {
      payload.is_public_achievement_list = data.isPublicAchievementList;
    }
    if (data.residentNav !== undefined) {
      payload.resident_nav = data.residentNav;
    }
    if (data.adminNav !== undefined) {
      payload.admin_nav = data.adminNav;
    }
    if (data.density !== undefined) {
      payload.density = data.density;
    }
    if (data.typography !== undefined) {
      payload.typography = data.typography;
    }
    if (data.theme !== undefined) {
      payload.theme = data.theme;
    }
    if (data.isReducedMotion !== undefined) {
      payload.is_reduced_motion = data.isReducedMotion;
    }
    if (data.clockFormat !== undefined) {
      payload.clock_format = data.clockFormat;
    }
    if (data.calendarView !== undefined) {
      payload.calendar_view = data.calendarView;
    }

    const { error } = await supabase
      .from("user_settings")
      .upsert(payload, { onConflict: "resident_id" });

    if (error) {
      handleSupabaseError(error);
    }
  },

  async verifyAccess(): Promise<void> {
    if (!supabase) {
      return;
    }
  }
};
