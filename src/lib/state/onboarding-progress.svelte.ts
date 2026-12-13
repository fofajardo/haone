import { createContext } from "svelte";
import type {
  OnboardingChecklistConfig,
  OnboardingTask,
  OnboardingTaskStatus
} from "$components/dashboard/onboarding-checklist";

export class OnboardingProgress {
  taskStatus(task: OnboardingTask): OnboardingTaskStatus | undefined {
    return task.completeOnActivation ? "completed" : undefined;
  }

  allRequiredDone(tasks: OnboardingTask[]) {
    return tasks.every((task) => !task.required || this.taskStatus(task) === "completed");
  }
}

export const [getResidentOnboarding, setResidentOnboarding] = createContext<{
  readonly checklist: OnboardingChecklistConfig | null;
  readonly progress: OnboardingProgress | null;
}>();
