import { getFeatureFlagValue } from "$api/utils/feature-flags";

const serviceRoutes = {
  finance: "/resident/finance",
  occupancy: "/resident/occupancy",
  laundry: "/resident/laundry",
  fridge: "/resident/fridge",
  paymentRequest: "/resident/payment-requests",
  announcement: "/resident/announcements",
  achievement: "/resident/achievements",
  leaderboards: "/resident/leaderboards",
  officers: "/resident/officers"
} as const;

function isBlockedService(value: unknown): value is keyof typeof serviceRoutes {
  return typeof value === "string" && Object.hasOwn(serviceRoutes, value);
}

type OnboardingCompletion =
  | { type: "button"; after: boolean; label: string }
  | { type: "linkVisited" }
  | { type: "pushNotification" }
  | { type: "input"; label: string; trueAnswer: string; after: boolean }
  | { type: "event"; event: string };

export interface OnboardingTask {
  id: string;
  title: string;
  description: string;
  required: boolean;
  completeOnActivation: boolean;
  completion: OnboardingCompletion | null;
  action: { label: string; href?: string; external?: boolean; type?: "start-tour" } | null;
}

interface OnboardingTourStep {
  id: string;
  target: string;
  title: string;
  description: string;
}

export interface OnboardingChecklistConfig {
  title: string;
  description: string;
  tasks: OnboardingTask[];
  blockServices: boolean;
  blockedPaths: string[];
  tourSteps: OnboardingTourStep[];
  display: {
    startMinimized: boolean;
    autoExpandNextTask: boolean;
    allowMinimize: boolean;
    allowDismissWhenComplete: boolean;
  };
}

export type OnboardingTaskStatus = "completed" | "skipped";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseCompletion(value: unknown): OnboardingCompletion | null {
  const rule = asRecord(value);

  switch (rule.type) {
    case "button":
      return {
        type: "button",
        after: rule.after === true,
        label: text(rule.label) || "Mark as done"
      };
    case "linkVisited":
      return { type: "linkVisited" };
    case "pushNotification":
      return { type: "pushNotification" };
    case "input": {
      const trueAnswer = text(rule.trueAnswer);
      return trueAnswer
        ? {
            type: "input",
            label: text(rule.label) || "Enter your answer",
            trueAnswer,
            after: rule.after === true
          }
        : null;
    }
    case "event": {
      const event = text(rule.event);
      return event ? { type: "event", event } : null;
    }
    default:
      return null;
  }
}

function matchesList(value: unknown, matches: (entry: string) => boolean, all = false) {
  if (value === undefined) return true;
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) return false;
  return value.length === 0 || (all ? value.every(matches) : value.some(matches));
}

function isVisible(value: unknown, accountType: string) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const visibility = asRecord(value);
  return (
    matchesList(visibility.roles, (role) => role === "resident") &&
    matchesList(visibility.accountTypes, (type) => type === accountType) &&
    matchesList(
      visibility.requiredFeatureFlags,
      (flag) => getFeatureFlagValue<boolean>(flag, false) === true,
      true
    )
  );
}

function taskAction(value: unknown): OnboardingTask["action"] {
  const action = asRecord(value);
  const label = text(action.label);
  if (!label) return null;

  if (action.type === "enable-push") {
    return { label, href: "/resident/settings#notifications" };
  }
  if (action.type === "start-tour") {
    return { label, type: "start-tour" };
  }

  if (action.type === "policy" || action.type === "external-link") {
    try {
      const url = new URL(text(action.url));
      if (url.protocol === "https:" && url.hostname !== "example.com") {
        return { label, href: url.href, external: true };
      }
    } catch {
    }
  }

  return { label };
}

function getTourSteps(value: unknown, accountType: string): OnboardingTourStep[] {
  const { steps } = asRecord(value);
  if (!Array.isArray(steps)) return [];

  const result: OnboardingTourStep[] = [];
  const ids = new Set<string>();
  for (const item of steps) {
    const step = asRecord(item);
    const id = text(step.id);
    const target = text(step.target);
    const title = text(step.title);
    if (!id || !target || !title || ids.has(id) || step.enabled === false) continue;
    if (!isVisible(step.visibility, accountType)) continue;
    ids.add(id);
    result.push({ id, target, title, description: text(step.description) });
  }
  return result;
}

export function getOnboardingChecklist(
  value: unknown,
  accountType: string
): OnboardingChecklistConfig | null {
  const config = asRecord(value);
  if (config.enabled !== true || !isVisible(config.visibility, accountType)) return null;
  if (!Array.isArray(config.tasks)) return null;

  const tasks: OnboardingTask[] = [];
  const ids = new Set<string>();

  for (const entry of config.tasks) {
    const task = asRecord(entry);
    const id = text(task.id);
    const title = text(task.title);
    if (!id || !title || ids.has(id) || task.enabled === false) continue;
    if (!isVisible(task.visibility, accountType)) continue;

    ids.add(id);
    tasks.push({
      id,
      title,
      description: text(task.description),
      required: task.required !== false,
      completeOnActivation: task.completion === true,
      completion: parseCompletion(task.completion),
      action: taskAction(task.action)
    });
  }

  if (tasks.length === 0) return null;
  const display = asRecord(config.display);
  return {
    title: text(config.title) || "Get started with HAOne",
    description: text(config.description),
    tasks,
    blockServices: config.blockServices === true,
    blockedPaths: Array.isArray(config.blockedServices)
      ? config.blockedServices.filter(isBlockedService).map((service) => serviceRoutes[service])
      : [],
    tourSteps: getTourSteps(config.tour, accountType),
    display: {
      allowMinimize: display.allowMinimize !== false,
      startMinimized: display.allowMinimize !== false && display.startMinimized === true,
      autoExpandNextTask: display.autoExpandNextTask !== false,
      allowDismissWhenComplete: display.allowDismissWhenComplete !== false
    }
  };
}
