import { createContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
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
