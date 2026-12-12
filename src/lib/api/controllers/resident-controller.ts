import { goto } from "$app/navigation";
import type { BrandingProfile } from "$lib/types";
import {
  type PaginatedResponse,
  type PaginationOptions,
  type ResidentRecord,
  type UserRecord,
  FeatureFlagKey,
  ReservationType
} from "$lib/types";
import { emailDispatcher } from "$state/dispatcher.svelte";
import { feeCodesState } from "$state/fee-codes.svelte";
import { ClearanceCertificateTemplate } from "$templates/clearance";
import { PaymentStatusTemplate, StatementOfAccountTemplate } from "$templates/payment-status";

import { parseCSVAmount } from "$utils/math";

export { parseCSVAmount };

import {
  type ResidentFilters,
  type UserFilters,
  residentService
} from "$api/services/resident-service";
import { fetchFeatureFlagMulti } from "$api/utils/feature-flags";
import { getCustomServices } from "$lib/services";

/**
 * Resolves the primary identifier (UUID) of the currently signed-in user.
 */
export async function getSignedInUserId(): Promise<string> {
  const { auth } = await import("$state/auth.svelte");
  if (!auth.userId) {
    throw new Error("User ID is unavailable.");
  }
  return auth.userId;
}

/**
 * Fetches resident status (dashboard context).
 */
export async function fetchResidentStatus(term?: number | null, bypassCache = false): Promise<any> {
  return residentService.fetchResidentStatus(term, bypassCache);
}

/**
 * Fetches joined resident data from Accounts and Resident records.
 */
export async function fetchResidents(
  bypassCache?: boolean,
  term?: number | null,
  includeFinancials?: boolean
): Promise<ResidentRecord[]>;
export async function fetchResidents(
  bypassCache: boolean,
  term: number | null | undefined,
  includeFinancials: boolean,
  filters: ResidentFilters | undefined,
  options: PaginationOptions
): Promise<PaginatedResponse<ResidentRecord>>;
export async function fetchResidents(
  bypassCache = false,
  term?: number | null,
  includeFinancials = true,
  filters?: ResidentFilters,
  options?: PaginationOptions
): Promise<ResidentRecord[] | PaginatedResponse<ResidentRecord>> {
  return residentService.fetchResidents(
    bypassCache,
    term,
    includeFinancials,
    undefined,
    filters,
    options
  );
}

export async function fetchUsers(bypassCache?: boolean): Promise<UserRecord[]>;
export async function fetchUsers(
  bypassCache: boolean,
  filters: UserFilters | undefined,
  options: PaginationOptions
): Promise<PaginatedResponse<UserRecord>>;
export async function fetchUsers(
  bypassCache = false,
  filters?: UserFilters,
  options?: PaginationOptions
): Promise<UserRecord[] | PaginatedResponse<UserRecord>> {
  return residentService.fetchUsers(bypassCache, filters, options);
}

/**
 * Fetches a single user by their ID.
 */
export async function fetchUserById(id: string, bypassCache = false): Promise<UserRecord | null> {
  return residentService.fetchUserById(id, bypassCache);
}

/**
 * Updates a user record in the database.
 */
export async function updateUser(userId: string, data: Partial<UserRecord>) {
  return residentService.updateUser(userId, data);
}

export async function addUser(data: Partial<UserRecord>) {
  return residentService.addUser(data);
}

export async function fetchReservationsByUserId(
  userId: string,
  bypassCache = false
): Promise<ResidentRecord[]> {
  const res = await residentService.fetchResidents(bypassCache, undefined, true, userId);
  return Array.isArray(res) ? res : res.items;
}

export async function fetchResidentsByRoom(
  room: string,
  termId?: number | null,
  bypassCache = false
): Promise<ResidentRecord[]> {
  const res = await residentService.fetchResidents(bypassCache, termId, true, undefined, { room });
  return Array.isArray(res) ? res : res.items;
}

export async function deleteUser(userId: string) {
  const reservations = await fetchReservationsByUserId(userId);
  if (reservations.length > 0) {
    throw new Error(`Cannot delete user: ${reservations.length} linked reservation(s) found.`);
  }
  return residentService.deleteUser(userId);
}

export async function determineAllowedAccountOptions() {
  // based on feature flag
  return await fetchFeatureFlagMulti(
    [FeatureFlagKey.ONBOARDING_ACCTYPE_UHO, FeatureFlagKey.ONBOARDING_ACCTYPE_ALUMNI],
    true
  );
}

export async function registerResident(data: Record<string, any>): Promise<void> {
  return residentService.registerResident(data);
}

/**
 * Stages a single status reminder email in the dispatcher.
 */
export function stageStatusEmail(
  resident: ResidentRecord,
  branding: BrandingProfile,
  options: {
    clearQueue?: boolean;
    customReminders?: string;
    redirect?: boolean;
  } = {}
) {
  if (options.clearQueue) {
    emailDispatcher.clear();
  }

  emailDispatcher.configType = "reminders";
  emailDispatcher.batchType = "REMINDER";

  if (options.customReminders) {
    emailDispatcher.customReminders = options.customReminders;
  } else if (branding.defaultReminders) {
    emailDispatcher.customReminders = branding.defaultReminders;
  }

  emailDispatcher.push(
    mapResidentToStagedEmail(resident, branding, "REMINDER", emailDispatcher.customReminders)
  );

  if (options.redirect) {
    goto("/admin/email-dispatcher");
  }
}

/**
 * Stages multiple statement of account emails.
 */
export function stageSoaEmailBatch(
  residents: ResidentRecord[],
  branding: BrandingProfile,
  options: {
    clearQueue?: boolean;
    customReminders?: string;
    redirect?: boolean;
  } = {}
) {
  if (options.clearQueue) {
    emailDispatcher.clear();
  }

  emailDispatcher.configType = "reminders";
  emailDispatcher.batchType = "SOA";

  if (options.customReminders) {
    emailDispatcher.customReminders = options.customReminders;
  } else if (branding.defaultReminders) {
    emailDispatcher.customReminders = branding.defaultReminders;
  }

  for (const r of residents) {
    emailDispatcher.push(
      mapResidentToStagedEmail(r, branding, "SOA", emailDispatcher.customReminders)
    );
  }

  if (options.redirect) {
    goto("/admin/email-dispatcher");
  }
}

/**
 * Stages multiple status reminder emails.
 */
export function stageStatusEmailBatch(
  residents: ResidentRecord[],
  branding: BrandingProfile,
  options: {
    clearQueue?: boolean;
    customReminders?: string;
    redirect?: boolean;
  } = {}
) {
  if (options.clearQueue) {
    emailDispatcher.clear();
  }

  emailDispatcher.configType = "reminders";
  emailDispatcher.batchType = "REMINDER";

  if (options.customReminders) {
    emailDispatcher.customReminders = options.customReminders;
  } else if (branding.defaultReminders) {
    emailDispatcher.customReminders = branding.defaultReminders;
  }

  for (const r of residents) {
    emailDispatcher.push(
      mapResidentToStagedEmail(r, branding, "REMINDER", emailDispatcher.customReminders)
    );
  }

  if (options.redirect) {
    goto("/admin/email-dispatcher");
  }
}

/**
 * Stages a single clearance certificate email.
 */
export function stageClearanceEmail(
  resident: ResidentRecord,
  branding: BrandingProfile,
  options: {
    clearQueue?: boolean;
    redirect?: boolean;
  } = {}
) {
  if (options.clearQueue) {
    emailDispatcher.clear();
  }

  emailDispatcher.configType = "reminders";
  emailDispatcher.batchType = "CLEARANCE";

  emailDispatcher.push(mapResidentToStagedClearance(resident, branding));

  if (options.redirect) {
    goto("/admin/email-dispatcher");
  }
}

/**
 * Stages multiple clearance certificate emails.
 */
export function stageClearanceEmailBatch(
  residents: ResidentRecord[],
  branding: BrandingProfile,
  options: {
    clearQueue?: boolean;
    redirect?: boolean;
  } = {}
) {
  if (options.clearQueue) {
    emailDispatcher.clear();
  }

  emailDispatcher.configType = "reminders";
  emailDispatcher.batchType = "CLEARANCE";

  for (const r of residents) {
    if (r.ceLink) {
      emailDispatcher.push(mapResidentToStagedClearance(r, branding));
    }
  }

  if (options.redirect) {
    goto("/admin/email-dispatcher");
  }
}

/**
 * Private mapper from record to staged email.
 */
function mapResidentToStagedEmail(
  resident: ResidentRecord,
  branding: BrandingProfile,
  template: "SOA" | "REMINDER",
  customReminders?: string
) {
  const fees = feeCodesState.list
    .filter((cfg) => cfg.isMandatory)
    .map((cfg) => {
      const fb = resident.feeBalances?.[cfg.id];
      return {
        id: cfg.id,
        label: cfg.label,
        base: fb?.base ?? 0,
        paid: fb?.paid ?? 0,
        waived: fb?.waived ?? 0,
        bal: fb?.balance ?? 0,
        collectionPeriods: fb?.collectionPeriods ?? 1
      };
    });

  return {
    id: resident.stno,
    to: resident.email,
    recipientName: resident.name,
    template: template === "SOA" ? StatementOfAccountTemplate : (PaymentStatusTemplate as any),
    data: {
      residentName: resident.name,
      room: resident.room,
      bed: resident.bed,
      fees,
      totalBase: resident.totalBase,
      paid: resident.paid,
      waived: resident.waived,
      bal: resident.bal,
      isFullyPaid: resident.isFullyPaid,
      reminders: customReminders || "",
      warnReservationCancellation: false,
      warnClearance: false,
      hideBedNotice: false,
      headerImageUrl: branding.emailHeaderUrl,
      replyTo: branding.replyTo
    },
    branding: branding
  };
}

/**
 * Private mapper from record to staged clearance email.
 */
function mapResidentToStagedClearance(resident: ResidentRecord, branding: BrandingProfile) {
  const ceLink = resident.ceLink.startsWith("/")
    ? `${window.location.origin}${resident.ceLink}`
    : resident.ceLink;

  return {
    id: resident.stno,
    to: resident.email,
    recipientName: resident.name,
    template: ClearanceCertificateTemplate as any,
    data: {
      residentName: resident.name,
      ceFullName: resident.ceFullName,
      termId: resident.termId,
      ceLink,
      ceRefNo: resident.ceRefNo
    },
    branding: branding
  };
}

/**
 * Clears a resident by generating a clearance link and updating the database.
 */
export async function clearResident(resident: ResidentRecord, issuerId: string) {
  const now = new Date();
  const dateString = now.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });

  const refNo = crypto.randomUUID();

  const publicLink = `/clearance/${refNo}`;

  await residentService.updateClearance(resident.residentId, resident.termId, {
    refNo,
    dateString,
    publicLink,
    issuerId
  });

  return { refNo, dateString, publicLink };
}

/**
 * Returns a standardized status string for a resident record based on payment progress.
 */
export function getPaymentStatus(r: ResidentRecord): string {
  if (r.ceIssued && r.ceIssued !== "" && r.ceIssued !== "#N/A" && r.ceIssued !== "N/A") {
    return "CLEARED";
  }
  if (r.bal < 0) {
    return "OVERPAID";
  }
  if (r.totalBase > 0 && r.bal <= 0) {
    return "FULLY_PAID";
  }
  if (r.totalBase === 0) {
    return "NO_RECORD";
  }

  const progress = (r.paid + r.waived) / r.totalBase;
  if (progress >= 0.5) {
    return "HALF_FULLY_PAID";
  }
  if (progress > 0) {
    return "PARTIALLY_PAID";
  }
  return "NO_PAYMENT";
}

/**
 * Standardized logic for matching a resident record against payment status filters.
 */
export function matchesStatusFilter(r: ResidentRecord, filter: string): boolean {
  if (filter === "ALL" || !r) {
    return true;
  }

  const status = getPaymentStatus(r);

  switch (filter) {
    case "FULLY_PAID":
      return status === "FULLY_PAID" || status === "CLEARED" || status === "OVERPAID";
    case "HALF_FULLY_PAID":
      return status === "HALF_FULLY_PAID";
    case "PARTIALLY_PAID":
      return status === "PARTIALLY_PAID";
    case "NO_PAYMENT":
      return status === "NO_PAYMENT";
    case "CLEARED":
      return status === "CLEARED";
    case "PENDING":
      return status !== "CLEARED" && status !== "FULLY_PAID" && status !== "OVERPAID";
    default:
      return true;
  }
}

// FIXME: This should be replaced with a less hacky RBAC system in the future.
//        The CASL.js pattern is already being followed here, however.

export function canAccessFridge(reservationType: string): boolean {
  const type = (reservationType || "").trim().toUpperCase();
  if (
    type === ReservationType.STUDENT ||
    type === ReservationType.BOOTCAMP ||
    type === ReservationType.TRANSIENT
  ) {
    return true;
  }
  return false;
}

export function canAccessLaundry(reservationType: string): boolean {
  const type = (reservationType || "").trim().toUpperCase();
  if (
    type === ReservationType.STUDENT ||
    type === ReservationType.BOOTCAMP ||
    type === ReservationType.TRANSIENT
  ) {
    return true;
  }
  return false;
}

export function canSeeLaundryNames(reservationType: string): boolean {
  const type = (reservationType || "").trim().toUpperCase();
  if (type !== ReservationType.TRANSIENT) {
    return true;
  }
  return false;
}

export function canAccessAchievements(reservationType: string): boolean {
  const type = (reservationType || "").trim().toUpperCase();
  if (
    type === ReservationType.STUDENT ||
    type === ReservationType.BOOTCAMP ||
    type === ReservationType.ALUMNUS
  ) {
    return true;
  }
  return false;
}
export function isResidentRouteAllowed(
  urlOrHref: string,
  reservationType: string,
  room?: string
): boolean {
  const type = (reservationType || "").trim().toUpperCase();

  if (urlOrHref.includes("/laundry")) {
    return canAccessLaundry(type);
  }

  if (urlOrHref.includes("/fridge")) {
    return canAccessFridge(type);
  }

  if (urlOrHref.includes("/achievements") || urlOrHref.includes("/leaderboards")) {
    return canAccessAchievements(type);
  }

  const customItems = getCustomServices("resident");
  const matched = customItems.find((item) => urlOrHref.startsWith(item.url));
  if (matched && matched.isAllowed) {
    return matched.isAllowed(type, room);
  }

  return true;
}

export async function changeReservationType(
  residentId: string,
  termId: number,
  newType: string
): Promise<void> {
  return residentService.changeReservationType(residentId, termId, newType);
}

export async function fetchAdminDashboardStats(termId: number, bypassCache = false) {
  return residentService.fetchAdminDashboardStats(termId, bypassCache);
}
