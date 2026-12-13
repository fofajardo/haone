import { createContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { settingsService } from "$api/services/settings-service";
import { notifications } from "$state/notifications.svelte";
import type {
  OnboardingChecklistConfig,
  OnboardingTask,
  OnboardingTaskStatus
} from "$components/dashboard/onboarding-checklist";

export class OnboardingProgress {
  readonly visitedLinks = new SvelteSet<string>();
  readonly taskStatuses = new SvelteMap<string, OnboardingTaskStatus>();
  readonly completedEvents = new SvelteSet<string>();

  loadStatus = $state<"idle" | "loading" | "ready" | "error">("idle");
  savedMinimized = $state<boolean | undefined>(undefined);
  dismissedAt = $state<string | null>(null);
  dismissedRequiredTaskIds = $state<string[]>([]);

  async load(residentId: string, instanceKey: string): Promise<void> {
    if (this.loadStatus === "loading" || this.loadStatus === "ready") return;

    this.loadStatus = "loading";

    try {
      const saved = await settingsService.fetchOnboardingProgress(residentId, instanceKey);

      this.visitedLinks.clear();
      this.taskStatuses.clear();

      for (const [taskId, task] of Object.entries(saved.tasks ?? {})) {
        if (task?.linkVisited === true) this.visitedLinks.add(taskId);
        if (task?.status === "completed" || task?.status === "skipped") {
          this.taskStatuses.set(taskId, task.status);
        }
      }

      this.savedMinimized = saved.minimized;
      this.dismissedAt = saved.dismissedAt ?? null;
      this.dismissedRequiredTaskIds = saved.dismissedRequiredTaskIds ?? [];
      this.loadStatus = "ready";
    } catch {
      this.loadStatus = "error";
    }
  }

  taskStatus(task: OnboardingTask): OnboardingTaskStatus | undefined {
    if (task.completeOnActivation) return "completed";

    const savedStatus = this.taskStatuses.get(task.id);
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
    if (rule?.type === "event" && this.completedEvents.has(rule.event)) return "completed";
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
