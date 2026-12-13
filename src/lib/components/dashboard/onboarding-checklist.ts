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

export interface OnboardingTask {
  id: string;
  title: string;
  description: string;
  required: boolean;
  completeOnActivation: boolean;
}

export interface OnboardingChecklistConfig {
  title: string;
  description: string;
  tasks: OnboardingTask[];
  blockServices: boolean;
  blockedPaths: string[];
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
      completeOnActivation: task.completion === true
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
    display: {
      allowMinimize: display.allowMinimize !== false,
      startMinimized: display.allowMinimize !== false && display.startMinimized === true,
      autoExpandNextTask: display.autoExpandNextTask !== false,
      allowDismissWhenComplete: display.allowDismissWhenComplete !== false
    }
  };
}
