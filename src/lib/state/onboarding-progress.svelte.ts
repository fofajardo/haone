import { createContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import {
  settingsService,
  type OnboardingProgressChange,
  type SavedOnboardingProgress
} from "$api/services/settings-service";
import { auth } from "$state/auth.svelte";
import { notifications } from "$state/notifications.svelte";
import type {
  OnboardingChecklistConfig,
  OnboardingTask,
  OnboardingTaskStatus
} from "$components/dashboard/onboarding-checklist";

export class OnboardingProgress {
  readonly visitedLinks = new SvelteSet<string>();
  readonly #taskStatuses = new SvelteMap<string, OnboardingTaskStatus>();
  readonly #pendingChanges: OnboardingProgressChange[] = [];
  #residentId = "";
  #instanceKey = "";

  loadStatus = $state<"idle" | "loading" | "ready" | "error">("idle");
  savedMinimized = $state<boolean | undefined>(undefined);
  dismissedAt = $state<string | null>(null);
  dismissedRequiredTaskIds = $state<string[]>([]);
  isSaving = $state(false);
  saveFailed = $state(false);

  async load(residentId: string, instanceKey: string): Promise<void> {
    if (this.loadStatus === "loading" || this.loadStatus === "ready") return;

    this.#residentId = residentId;
    this.#instanceKey = instanceKey;
    this.loadStatus = "loading";

    try {
      const saved = await settingsService.fetchOnboardingProgress(residentId, instanceKey);
      this.#applySavedProgress(saved);
      this.loadStatus = "ready";
    } catch {
      this.loadStatus = "error";
    }
  }

  recordLinkVisit(taskId: string) {
    if (
      this.visitedLinks.has(taskId) ||
      this.#pendingChanges.some((change) => change.type === "visitLink" && change.taskId === taskId)
    ) {
      return;
    }
    this.save({ type: "visitLink", taskId });
  }

  save(change: OnboardingProgressChange) {
    if (this.loadStatus !== "ready") return;

    this.#pendingChanges.push(change);
    void this.savePendingChanges();
  }

  async savePendingChanges(): Promise<void> {
    if (this.isSaving || !this.#pendingChanges.length) return;

    this.isSaving = true;
    this.saveFailed = false;

    try {
      while (this.#pendingChanges.length) {
        if (auth.userId !== this.#residentId) {
          this.#pendingChanges.length = 0;
          return;
        }

        const change = this.#pendingChanges[0];
        const saved = await settingsService.saveOnboardingProgress(this.#instanceKey, change);
        this.#pendingChanges.shift();
        this.#applySavedProgress(saved);
      }
    } catch {
      this.saveFailed = true;
    } finally {
      this.isSaving = false;
    }
  }

  #applySavedProgress(saved: SavedOnboardingProgress) {
    this.visitedLinks.clear();
    this.#taskStatuses.clear();

    for (const [taskId, task] of Object.entries(saved.tasks ?? {})) {
      if (task?.linkVisited === true) this.visitedLinks.add(taskId);
      if (task?.status === "completed" || task?.status === "skipped") {
        this.#taskStatuses.set(taskId, task.status);
      }
    }

    this.savedMinimized = saved.minimized;
    this.dismissedAt = saved.dismissedAt ?? null;
    this.dismissedRequiredTaskIds = saved.dismissedRequiredTaskIds ?? [];
  }

  taskStatus(task: OnboardingTask): OnboardingTaskStatus | undefined {
    if (task.completeOnActivation) return "completed";

    const savedStatus = this.#taskStatuses.get(task.id);
    if (savedStatus) return savedStatus;

    const rule = task.completion;
    if (rule?.type === "linkVisited" && this.visitedLinks.has(task.id)) return "completed";
    if (
      rule?.type === "pushNotification" &&
      notifications.permission === "granted" &&
      notifications.isSubscribed
    ) {
      return "completed";
    }
    return undefined;
  }

  allRequiredDone(tasks: OnboardingTask[]) {
    return tasks.every((task) => !task.required || this.taskStatus(task) === "completed");
  }
}

export const [getResidentOnboarding, setResidentOnboarding] = createContext<{
  readonly checklist: OnboardingChecklistConfig | null;
  readonly progress: OnboardingProgress | null;
}>();
