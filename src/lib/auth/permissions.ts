import { AbilityBuilder, createMongoAbility, type MongoAbility } from "@casl/ability";

export type AppAction =
  | "manage"
  | "read"
  | "create"
  | "update"
  | "delete"
  | "audit"
  | "unaudit"
  | "waive"
  | "refund"
  | "read_private"
  | "issue"
  | "revoke"
  | "review"
  | "export"
  | "clearance"
  | "delist"
  | "read_pii"
  | "manage_permissions"
  | "read_hidden"
  | "award"
  | "send"
  | "reserve"
  | "use"
  | "claim"
  | "submit"
  | "download"
  | "edit_profile"
  | "access"
  | "read_all"
  | "set_active"
  | "view";

export type AppSubject =
  | "all"
  | "App"
  | "Transaction"
  | "Receipt"
  | "PaymentRequest"
  | "FinancialReport"
  | "Fee"
  | "Term"
  | "User"
  | "Reservation"
  | "Registration"
  | "Officer"
  | "Laundry"
  | "Fridge"
  | "StaticIp"
  | "Announcement"
  | "Achievement"
  | "Email"
  | "Push"
  | "Clearance"
  | "Setting";

export type AppAbility = MongoAbility<[AppAction, AppSubject]>;

export interface PermissionDefinition {
  key: string;
  label: string;
  description: string;
  group: string;
  isRestriction?: boolean;
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  // Superadmin
  {
    key: "*",
    label: "Superadmin (Full Access)",
    description: "Unrestricted access to all admin modules, data, and settings.",
    group: "System"
  },

  // Transactions & Financials
  {
    key: "transactions:read",
    label: "Read All Transactions",
    description: "View all journal entries across all officers and residents.",
    group: "Financials"
  },
  {
    key: "transactions:read:own",
    label: "Read Own Recorded Transactions",
    description: "View only transactions recorded by this user.",
    group: "Financials"
  },
  {
    key: "transactions:create",
    label: "Create Transactions",
    description: "Record new journal entries.",
    group: "Financials"
  },
  {
    key: "transactions:update",
    label: "Update All Transactions",
    description: "Edit any unaudited transaction.",
    group: "Financials"
  },
  {
    key: "transactions:update:own",
    label: "Update Own Transactions",
    description: "Edit only unaudited transactions recorded by this user.",
    group: "Financials"
  },
  {
    key: "transactions:delete",
    label: "Delete Transactions",
    description: "Delete unaudited transactions.",
    group: "Financials"
  },
  {
    key: "transactions:audit",
    label: "Audit Transactions",
    description: "Mark transactions as audited (locks further edits).",
    group: "Financials"
  },
  {
    key: "transactions:unaudit",
    label: "Unaudit Transactions",
    description: "Unlock already-audited transactions for editing.",
    group: "Financials"
  },
  {
    key: "transactions:waive",
    label: "Waive Fees",
    description: "Record fee waivers on resident ledgers.",
    group: "Financials"
  },
  {
    key: "transactions:refund",
    label: "Issue Refunds",
    description: "Record refunds and negative adjustments.",
    group: "Financials"
  },
  {
    key: "transactions:export",
    label: "Export Transactions",
    description: "Export ledger CSV and PDF reports.",
    group: "Financials"
  },
  {
    key: "transactions:notes_private",
    label: "Read/Write Private Notes",
    description: "View and edit officer-only private transaction notes.",
    group: "Financials"
  },
  {
    key: "receipts:issue",
    label: "Issue Receipts",
    description: "Issue and manage acknowledgment receipts.",
    group: "Financials"
  },
  {
    key: "receipts:revoke",
    label: "Revoke Receipts",
    description: "Void or delete already-issued acknowledgment receipts.",
    group: "Financials"
  },
  {
    key: "payment_requests:read",
    label: "Read Payment Requests",
    description: "View resident-submitted payment requests.",
    group: "Financials"
  },
  {
    key: "payment_requests:review",
    label: "Review Payment Requests",
    description: "Approve or decline resident payment requests.",
    group: "Financials"
  },
  {
    key: "financial_report:read",
    label: "View Financial Reports",
    description: "Access financial report summaries and charts.",
    group: "Financials"
  },
  {
    key: "financial_report:export",
    label: "Export Financial Reports",
    description: "Generate and download financial report PDFs.",
    group: "Financials"
  },
  {
    key: "fees:read",
    label: "Read Fees & Fund Accounts",
    description: "View fee codes, schedules, fund accounts, and terms.",
    group: "Financials"
  },
  {
    key: "fees:manage",
    label: "Manage Fees & Fund Accounts",
    description: "Create, edit, and retire fee codes, schedules, fund accounts, and terms.",
    group: "Financials"
  },

  // Residents, Users & Rooms
  {
    key: "users:read",
    label: "Read All Users",
    description: "View all user profiles across all terms (e.g. President/Superadmin).",
    group: "Users & Rooms"
  },
  {
    key: "users:read:active_term",
    label: "Read Active-Term Residents",
    description: "View only users with an active reservation in the current term (plus self).",
    group: "Users & Rooms"
  },
  {
    key: "users:read_pii",
    label: "Read User PII",
    description: "View sensitive fields (secondary contact, address, notes).",
    group: "Users & Rooms"
  },
  {
    key: "users:create",
    label: "Create Users",
    description: "Create new user records.",
    group: "Users & Rooms"
  },
  {
    key: "users:update",
    label: "Update Users",
    description: "Edit user profile details.",
    group: "Users & Rooms"
  },
  {
    key: "users:delete",
    label: "Delete Users",
    description: "Delete unlinked user records.",
    group: "Users & Rooms"
  },
  {
    key: "users:manage_permissions",
    label: "Manage Permissions",
    description: "Grant, revoke, and assign permission presets to users.",
    group: "Users & Rooms"
  },
  {
    key: "reservations:read",
    label: "Read Reservations & Rooms",
    description: "View room assignments, occupancy, and clearance status.",
    group: "Users & Rooms"
  },
  {
    key: "reservations:manage",
    label: "Manage Reservations & Rooms",
    description: "Assign rooms and change reservation types.",
    group: "Users & Rooms"
  },
  {
    key: "reservations:clearance",
    label: "Issue Clearance",
    description: "Issue clearance certificates to residents.",
    group: "Users & Rooms"
  },
  {
    key: "reservations:delist",
    label: "Delist Residents",
    description: "Process early checkout, LOA, transfer, or removal from a term.",
    group: "Users & Rooms"
  },
  {
    key: "residents:export",
    label: "Export Resident Reports",
    description: "Export resident lists, attendance sheets, and officer rosters.",
    group: "Users & Rooms"
  },
  {
    key: "registrations:read",
    label: "Read Registrations",
    description: "View resident onboarding registrations.",
    group: "Users & Rooms"
  },
  {
    key: "registrations:review",
    label: "Review Registrations",
    description: "Approve, sync, or decline onboarding registrations.",
    group: "Users & Rooms"
  },
  {
    key: "officers:read",
    label: "Read Officers",
    description: "View officer roster.",
    group: "Users & Rooms"
  },
  {
    key: "officers:manage",
    label: "Manage Officers",
    description: "Add, edit, or remove officer positions.",
    group: "Users & Rooms"
  },

  // Operations & Comms
  {
    key: "laundry:read",
    label: "Read All Laundry",
    description: "View all laundry reservations.",
    group: "Operations"
  },
  {
    key: "laundry:manage",
    label: "Manage Laundry",
    description: "Override or delete any resident laundry booking.",
    group: "Operations"
  },
  {
    key: "fridge:read",
    label: "Read All Fridge Items",
    description: "View all resident fridge items.",
    group: "Operations"
  },
  {
    key: "fridge:manage",
    label: "Manage Fridge Items",
    description: "Edit or remove any resident fridge item.",
    group: "Operations"
  },
  {
    key: "static_ip:read",
    label: "Read Static IPs",
    description: "View all static IP assignments.",
    group: "Operations"
  },
  {
    key: "static_ip:manage",
    label: "Manage Static IPs",
    description: "Add, edit, or revoke static IP assignments.",
    group: "Operations"
  },
  {
    key: "announcements:read_hidden",
    label: "Read Hidden Announcements",
    description: "View admin-only and unlisted announcements.",
    group: "Operations"
  },
  {
    key: "announcements:manage",
    label: "Manage Announcements",
    description: "Create, edit, and delete announcements.",
    group: "Operations"
  },
  {
    key: "achievements:read",
    label: "Read All Achievements",
    description: "View all achievement logs including private ones.",
    group: "Operations"
  },
  {
    key: "achievements:manage",
    label: "Manage Achievements",
    description: "Create, edit, and delete achievement definitions.",
    group: "Operations"
  },
  {
    key: "achievements:award",
    label: "Award Achievements",
    description: "Grant or revoke achievements for residents.",
    group: "Operations"
  },
  {
    key: "dispatcher:email",
    label: "Email Dispatcher",
    description: "Access email dispatcher and send emails.",
    group: "Operations"
  },
  {
    key: "push:send",
    label: "Send Push Notifications",
    description: "Send web push notifications to residents.",
    group: "Operations"
  },
  {
    key: "terms:read:all",
    label: "Read All Terms",
    description: "View term-limited data across all historical terms (otherwise active term only).",
    group: "System"
  },
  {
    key: "terms:set_active",
    label: "Set Active Term",
    description: "Change the active academic term.",
    group: "System"
  },
  {
    key: "settings:manage",
    label: "Manage System Settings",
    description: "Edit constants, branding, and feature flags.",
    group: "System"
  },

  // Resident Restrictions (Deny Rules)
  {
    key: "!laundry:reserve",
    label: "Block Laundry Reservations",
    description: "Prevent resident from booking laundry slots.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!fridge:use",
    label: "Block Fridge Usage",
    description: "Prevent resident from adding or managing fridge items.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!static_ip:claim",
    label: "Block Static IP Claims",
    description: "Prevent resident from claiming static IP addresses.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!payment_requests:submit",
    label: "Block Payment Requests",
    description: "Prevent resident from submitting payment requests.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!achievements:view",
    label: "Block Achievements Access",
    description: "Prevent resident from viewing achievements.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!clearance:download",
    label: "Block Clearance Download",
    description: "Prevent resident from downloading their clearance PDF.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!profile:edit",
    label: "Lock Profile Self-Edit",
    description: "Prevent resident from editing their lived name, nickname, or links.",
    group: "Restrictions",
    isRestriction: true
  },
  {
    key: "!app:ban",
    label: "Ban Account",
    description: "Block user from accessing the application entirely.",
    group: "Restrictions",
    isRestriction: true
  }
];

export interface PermissionPreset {
  id: string;
  label: string;
  description: string;
  permissions: string[];
}

export const PERMISSION_PRESETS: PermissionPreset[] = [
  {
    id: "resident",
    label: "Resident (Default)",
    description: "Standard resident access with no admin permissions.",
    permissions: []
  },
  {
    id: "superadmin",
    label: "Superadmin / President",
    description: "Full unrestricted access to all modules.",
    permissions: ["*"]
  },
  {
    id: "treasurer",
    label: "Treasurer / Finance Officer",
    description: "Manage transactions, receipts, payment requests, reports, and fees (no audit).",
    permissions: [
      "transactions:read",
      "transactions:create",
      "transactions:update",
      "transactions:delete",
      "transactions:notes_private",
      "receipts:issue",
      "payment_requests:read",
      "payment_requests:review",
      "financial_report:read",
      "financial_report:export",
      "fees:read",
      "fees:manage",
      "terms:read:all",
      "users:read:active_term",
      "reservations:read",
      "dispatcher:email"
    ]
  },
  {
    id: "auditor",
    label: "Auditor",
    description: "Read-only financial access plus transaction auditing.",
    permissions: [
      "transactions:read",
      "transactions:audit",
      "transactions:notes_private",
      "financial_report:read",
      "financial_report:export",
      "payment_requests:read",
      "fees:read",
      "terms:read:all",
      "users:read:active_term",
      "reservations:read"
    ]
  },
  {
    id: "collector",
    label: "Collector / Assistant Treasurer",
    description:
      "Record transactions, view own entries, review payment requests, and issue receipts.",
    permissions: [
      "transactions:read:own",
      "transactions:create",
      "transactions:update:own",
      "payment_requests:read",
      "payment_requests:review",
      "receipts:issue",
      "users:read:active_term",
      "reservations:read"
    ]
  },
  {
    id: "secretary",
    label: "Secretary / Records Officer",
    description:
      "Manage active-term residents, reservations, onboarding, announcements, and emails.",
    permissions: [
      "users:read:active_term",
      "users:read_pii",
      "users:create",
      "users:update",
      "reservations:read",
      "reservations:manage",
      "registrations:read",
      "registrations:review",
      "announcements:read_hidden",
      "announcements:manage",
      "terms:read:all",
      "dispatcher:email"
    ]
  },
  {
    id: "network",
    label: "Network / IT Officer",
    description: "Manage static IP assignments for active-term residents.",
    permissions: [
      "static_ip:read",
      "static_ip:manage",
      "users:read:active_term",
      "reservations:read"
    ]
  },
  {
    id: "facilities",
    label: "House / Facilities Officer",
    description: "Manage laundry bookings and fridge items for active-term residents.",
    permissions: [
      "laundry:read",
      "laundry:manage",
      "fridge:read",
      "fridge:manage",
      "users:read:active_term",
      "reservations:read"
    ]
  },
  {
    id: "activities",
    label: "Activities / Achievements Officer",
    description: "Manage achievements, awards, and announcements.",
    permissions: [
      "achievements:read",
      "achievements:manage",
      "achievements:award",
      "announcements:read_hidden",
      "announcements:manage",
      "users:read:active_term"
    ]
  }
];

export function hasAnyAdminPermission(permissions: string[] | null | undefined): boolean {
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return false;
  }
  return permissions.some((p) => typeof p === "string" && p.length > 0 && !p.startsWith("!"));
}

export function hasPermissionKey(permissions: string[] | null | undefined, perm: string): boolean {
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return false;
  }
  if (permissions.includes("*")) {
    return true;
  }
  if (permissions.includes(perm)) {
    return true;
  }
  const modulePrefix = perm.split(":")[0];
  if (modulePrefix && permissions.includes(`${modulePrefix}:*`)) {
    return true;
  }
  return false;
}

export function isRestrictedKey(
  permissions: string[] | null | undefined,
  restriction: string
): boolean {
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return false;
  }
  const key = restriction.startsWith("!") ? restriction : `!${restriction}`;
  return permissions.includes(key);
}

export function buildAbility(
  permissions: string[] | null | undefined,
  userId?: string | null
): AppAbility {
  const { can, cannot, build } = new AbilityBuilder<AppAbility>(createMongoAbility);
  const perms = Array.isArray(permissions) ? permissions : [];

  // Default resident capabilities (can be overridden by `!` restrictions below)
  can("access", "App");
  can("reserve", "Laundry");
  can("use", "Fridge");
  can("claim", "StaticIp");
  can("submit", "PaymentRequest");
  can("view", "Achievement");
  can("download", "Clearance");
  can("edit_profile", "User");

  if (perms.includes("*")) {
    can("manage", "all");
  } else {
    const uid = userId || "__none__";
    for (const p of perms) {
      if (p.startsWith("!")) {
        continue;
      }
      switch (p) {
        case "transactions:read":
          can("read", "Transaction");
          break;
        case "transactions:read:own":
          can("read", "Transaction", { creatorId: uid } as any);
          break;
        case "transactions:create":
          can("create", "Transaction");
          break;
        case "transactions:update":
          can("update", "Transaction");
          break;
        case "transactions:update:own":
          can("update", "Transaction", { creatorId: uid } as any);
          break;
        case "transactions:delete":
          can("delete", "Transaction");
          break;
        case "transactions:audit":
          can("audit", "Transaction");
          break;
        case "transactions:unaudit":
          can("unaudit", "Transaction");
          break;
        case "transactions:waive":
          can("waive", "Transaction");
          break;
        case "transactions:refund":
          can("refund", "Transaction");
          break;
        case "transactions:export":
          can("export", "Transaction");
          break;
        case "transactions:notes_private":
          can("read_private", "Transaction");
          break;
        case "receipts:issue":
          can("issue", "Receipt");
          break;
        case "receipts:revoke":
          can("revoke", "Receipt");
          break;
        case "payment_requests:read":
          can("read", "PaymentRequest");
          break;
        case "payment_requests:review":
          can("review", "PaymentRequest");
          break;
        case "financial_report:read":
          can("read", "FinancialReport");
          break;
        case "financial_report:export":
          can("export", "FinancialReport");
          break;
        case "fees:read":
          can("read", "Fee");
          break;
        case "fees:manage":
          can("manage", "Fee");
          break;
        case "users:read":
          can("read", "User");
          break;
        case "users:read:active_term":
          can("read", "User", { activeTermOnly: true } as any);
          break;
        case "terms:read:all":
          can("read_all", "Term");
          break;
        case "terms:set_active":
          can("set_active", "Term");
          break;
        case "users:read_pii":
          can("read_pii", "User");
          break;
        case "users:create":
          can("create", "User");
          break;
        case "users:update":
          can("update", "User");
          break;
        case "users:delete":
          can("delete", "User");
          break;
        case "users:manage_permissions":
          can("manage_permissions", "User");
          break;
        case "reservations:read":
          can("read", "Reservation");
          break;
        case "reservations:manage":
          can("manage", "Reservation");
          break;
        case "reservations:clearance":
          can("clearance", "Reservation");
          break;
        case "reservations:delist":
          can("delist", "Reservation");
          break;
        case "residents:export":
          can("export", "Reservation");
          break;
        case "registrations:read":
          can("read", "Registration");
          break;
        case "registrations:review":
          can("review", "Registration");
          break;
        case "officers:read":
          can("read", "Officer");
          break;
        case "officers:manage":
          can("manage", "Officer");
          break;
        case "laundry:read":
          can("read", "Laundry");
          break;
        case "laundry:manage":
          can("manage", "Laundry");
          break;
        case "fridge:read":
          can("read", "Fridge");
          break;
        case "fridge:manage":
          can("manage", "Fridge");
          break;
        case "static_ip:read":
          can("read", "StaticIp");
          break;
        case "static_ip:manage":
          can("manage", "StaticIp");
          break;
        case "announcements:read_hidden":
          can("read_hidden", "Announcement");
          break;
        case "announcements:manage":
          can("manage", "Announcement");
          break;
        case "achievements:read":
          can("read", "Achievement");
          break;
        case "achievements:manage":
          can("manage", "Achievement");
          break;
        case "achievements:award":
          can("award", "Achievement");
          break;
        case "dispatcher:email":
          can("send", "Email");
          break;
        case "push:send":
          can("send", "Push");
          break;
        case "settings:manage":
          can("manage", "Setting");
          break;
      }
    }
  }

  // Apply explicit resident restrictions (always take precedence)
  for (const p of perms) {
    if (!p.startsWith("!")) {
      continue;
    }
    switch (p) {
      case "!laundry:reserve":
        cannot("reserve", "Laundry");
        break;
      case "!fridge:use":
        cannot("use", "Fridge");
        break;
      case "!static_ip:claim":
        cannot("claim", "StaticIp");
        break;
      case "!payment_requests:submit":
        cannot("submit", "PaymentRequest");
        break;
      case "!achievements:view":
        cannot("view", "Achievement");
        break;
      case "!clearance:download":
        cannot("download", "Clearance");
        break;
      case "!profile:edit":
        cannot("edit_profile", "User");
        break;
      case "!app:ban":
        cannot("access", "App");
        break;
    }
  }

  return build();
}

/**
 * Route-level PBAC guard for `/admin/*` paths.
 */
export function isAdminRouteAllowed(pathname: string, ability: AppAbility): boolean {
  if (ability.can("manage", "all")) {
    return true;
  }
  if (pathname === "/admin" || pathname === "/admin/") {
    return true;
  }
  if (pathname.startsWith("/admin/transactions/requests")) {
    return ability.can("read", "PaymentRequest") || ability.can("review", "PaymentRequest");
  }
  if (pathname.startsWith("/admin/transactions/pending")) {
    return ability.can("issue", "Receipt") || ability.can("read", "Transaction");
  }
  if (pathname.startsWith("/admin/transactions/add")) {
    return ability.can("create", "Transaction");
  }
  if (pathname.startsWith("/admin/transactions")) {
    return ability.can("read", "Transaction");
  }
  if (pathname.startsWith("/admin/financial-report/export")) {
    return ability.can("export", "FinancialReport");
  }
  if (pathname.startsWith("/admin/financial-report")) {
    return ability.can("read", "FinancialReport");
  }
  if (pathname.startsWith("/admin/fees")) {
    return ability.can("read", "Fee") || ability.can("manage", "Fee");
  }
  if (pathname.startsWith("/admin/users")) {
    return ability.can("read", "User");
  }
  if (pathname.startsWith("/admin/residents/sync")) {
    return ability.can("read", "Registration") || ability.can("review", "Registration");
  }
  if (pathname.startsWith("/admin/residents/officers")) {
    return ability.can("read", "Officer") || ability.can("manage", "Officer");
  }
  if (pathname.startsWith("/admin/residents/export")) {
    return ability.can("export", "Reservation") || ability.can("read", "Reservation");
  }
  if (pathname.startsWith("/admin/residents") || pathname.startsWith("/admin/rooms")) {
    return ability.can("read", "Reservation") || ability.can("manage", "Reservation");
  }
  if (pathname.startsWith("/admin/laundry")) {
    return ability.can("read", "Laundry") || ability.can("manage", "Laundry");
  }
  if (pathname.startsWith("/admin/fridge")) {
    return ability.can("read", "Fridge") || ability.can("manage", "Fridge");
  }
  if (pathname.startsWith("/admin/static-ip")) {
    return ability.can("read", "StaticIp") || ability.can("manage", "StaticIp");
  }
  if (pathname.startsWith("/admin/announcements")) {
    return ability.can("read_hidden", "Announcement") || ability.can("manage", "Announcement");
  }
  if (pathname.startsWith("/admin/achievements") || pathname.startsWith("/admin/leaderboards")) {
    return (
      ability.can("read", "Achievement") ||
      ability.can("manage", "Achievement") ||
      ability.can("award", "Achievement")
    );
  }
  if (pathname.startsWith("/admin/dispatcher")) {
    return ability.can("send", "Email");
  }
  if (pathname.startsWith("/admin/settings")) {
    return ability.can("manage", "Setting");
  }
  return true;
}
