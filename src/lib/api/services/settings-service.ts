import type { UserSettingsRecord } from "$lib/types";
import { isUuid } from "$utils/parsers";
import { cachedQuery, handleSupabaseError, supabase } from "./common";

export type OnboardingTaskStatus = "completed" | "skipped";

export interface SavedOnboardingProgress {
  tasks: Record<string, { linkVisited?: boolean; status?: OnboardingTaskStatus }>;
  minimized?: boolean;
  dismissedAt?: string | null;
  dismissedRequiredTaskIds?: string[];
}

export type OnboardingProgressChange =
  | { type: "visitLink"; taskId: string }
  | { type: "setTaskStatus"; taskId: string; status: OnboardingTaskStatus }
  | { type: "setMinimized"; minimized: boolean }
  | { type: "dismiss"; requiredTaskIds: string[] };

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
          calendarView: data.calendar_view || "week"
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

  async fetchOnboardingProgress(
    residentId: string,
    instanceKey: string
  ): Promise<SavedOnboardingProgress> {
    if (!supabase) throw new Error("Supabase is unavailable.");
    if (!isUuid(residentId)) throw new Error("Invalid resident ID.");

    const key = instanceKey.trim();
    if (!key) throw new Error("Missing onboarding instance key.");

    const { data, error } = await supabase
      .from("user_settings")
      .select("onboarding_progress")
      .eq("resident_id", residentId)
      .maybeSingle();

    if (error) handleSupabaseError(error);

    const profiles = data?.onboarding_progress as
      | Record<string, SavedOnboardingProgress>
      | undefined;
    const saved = profiles && Object.hasOwn(profiles, key) ? profiles[key] : undefined;
    return saved ?? { tasks: {} };
  },

  async saveOnboardingProgress(
    instanceKey: string,
    change: OnboardingProgressChange
  ): Promise<SavedOnboardingProgress> {
    if (!supabase) throw new Error("Supabase is unavailable.");

    const key = instanceKey.trim();
    if (!key) throw new Error("Missing onboarding instance key.");

    const { data, error } = await supabase.rpc("save_onboarding_progress", {
      p_instance_key: key,
      p_change: change
    });

    if (error) handleSupabaseError(error);
    if (!data) throw new Error("Supabase did not return the saved onboarding progress.");

    return data as SavedOnboardingProgress;
  },

  async verifyAccess(): Promise<void> {
    if (!supabase) {
      return;
    }
  }
};
