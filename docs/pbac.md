# Permission-Based Access Control (PBAC)

Permissions are stored as a JSONB array of strings on `public.users.permissions` (default `[]`).

- **No grant permissions** (empty `[]` or only `!`-prefixed restrictions) = standard **resident** role.
- **Any grant permission** = can access the `/admin` dashboard.
- **`*`** = superadmin wildcard (unrestricted access).
- **`!` prefix** = explicit resident-side restriction (always takes precedence over default resident capabilities).

## Permissions

### System

| Permission         | CASL Rule                   | Description                                                                                   |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------- |
| `*`                | `can("manage", "all")`      | Superadmin — unrestricted access to all admin modules, data, and settings.                    |
| `terms:read:all`   | `can("read_all", "Term")`   | View term-limited data across all historical terms (otherwise restricted to the active term). |
| `terms:set_active` | `can("set_active", "Term")` | Change the active academic term.                                                              |
| `settings:manage`  | `can("manage", "Setting")`  | Edit system constants, branding, and feature flags.                                           |

### Financials

| Permission                   | CASL Rule                                     | Description                                                               |
| ---------------------------- | --------------------------------------------- | ------------------------------------------------------------------------- |
| `transactions:read`          | `can("read", "Transaction")`                  | View all journal entries across all officers and residents.               |
| `transactions:read:own`      | `can("read", "Transaction", { creatorId })`   | View only transactions recorded by this user.                             |
| `transactions:create`        | `can("create", "Transaction")`                | Record new journal entries.                                               |
| `transactions:update`        | `can("update", "Transaction")`                | Edit any unaudited transaction.                                           |
| `transactions:update:own`    | `can("update", "Transaction", { creatorId })` | Edit only unaudited transactions recorded by this user.                   |
| `transactions:delete`        | `can("delete", "Transaction")`                | Delete unaudited transactions.                                            |
| `transactions:audit`         | `can("audit", "Transaction")`                 | Mark transactions as audited (sets `auditor_id` and locks further edits). |
| `transactions:unaudit`       | `can("unaudit", "Transaction")`               | Unlock already-audited transactions for editing.                          |
| `transactions:waive`         | `can("waive", "Transaction")`                 | Record fee waivers on resident ledgers.                                   |
| `transactions:refund`        | `can("refund", "Transaction")`                | Record refunds and negative adjustments.                                  |
| `transactions:export`        | `can("export", "Transaction")`                | Export ledger CSV and PDF reports.                                        |
| `transactions:notes_private` | `can("read_private", "Transaction")`          | View and edit officer-only private transaction notes.                     |
| `receipts:issue`             | `can("issue", "Receipt")`                     | Issue and manage acknowledgment receipts.                                 |
| `receipts:revoke`            | `can("revoke", "Receipt")`                    | Void or delete already-issued acknowledgment receipts.                    |
| `payment_requests:read`      | `can("read", "PaymentRequest")`               | View resident-submitted payment requests.                                 |
| `payment_requests:review`    | `can("review", "PaymentRequest")`             | Approve or decline resident payment requests.                             |
| `financial_report:read`      | `can("read", "FinancialReport")`              | Access financial report summaries and charts.                             |
| `financial_report:export`    | `can("export", "FinancialReport")`            | Generate and download financial report PDFs.                              |
| `fees:read`                  | `can("read", "Fee")`                          | View fee codes, schedules, fund accounts, and terms.                      |
| `fees:manage`                | `can("manage", "Fee")`                        | Create, edit, and retire fee codes, schedules, fund accounts, and terms.  |

### Users & Rooms

| Permission                 | CASL Rule                                       | Description                                                                               |
| -------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `users:read`               | `can("read", "User")`                           | View all user profiles across all terms (e.g. President/Superadmin).                      |
| `users:read:active_term`   | `can("read", "User", { activeTermOnly: true })` | View only users with an active reservation in the current term (plus self).               |
| `users:read_pii`           | `can("read_pii", "User")`                       | View redacted PII fields in `users_view` (`secondary_contact`, `address`, `notes`, etc.). |
| `users:create`             | `can("create", "User")`                         | Create new user records.                                                                  |
| `users:update`             | `can("update", "User")`                         | Edit user profile details.                                                                |
| `users:delete`             | `can("delete", "User")`                         | Delete unlinked user records.                                                             |
| `users:manage_permissions` | `can("manage_permissions", "User")`             | Grant, revoke, and assign permission presets to users.                                    |
| `reservations:read`        | `can("read", "Reservation")`                    | View room assignments, occupancy, and clearance status.                                   |
| `reservations:manage`      | `can("manage", "Reservation")`                  | Assign rooms and change reservation types.                                                |
| `reservations:clearance`   | `can("clearance", "Reservation")`               | Issue clearance certificates to residents.                                                |
| `reservations:delist`      | `can("delist", "Reservation")`                  | Process early checkout, LOA, transfer, or removal from a term.                            |
| `residents:export`         | `can("export", "Reservation")`                  | Export resident lists, attendance sheets, and officer rosters.                            |
| `registrations:read`       | `can("read", "Registration")`                   | View resident onboarding registrations.                                                   |
| `registrations:review`     | `can("review", "Registration")`                 | Approve, sync, or decline onboarding registrations.                                       |
| `officers:read`            | `can("read", "Officer")`                        | View officer roster.                                                                      |
| `officers:manage`          | `can("manage", "Officer")`                      | Add, edit, or remove officer positions.                                                   |

### Operations

| Permission                  | CASL Rule                            | Description                                       |
| --------------------------- | ------------------------------------ | ------------------------------------------------- |
| `laundry:read`              | `can("read", "Laundry")`             | View all laundry reservations.                    |
| `laundry:manage`            | `can("manage", "Laundry")`           | Override or delete any resident laundry booking.  |
| `fridge:read`               | `can("read", "Fridge")`              | View all resident fridge items.                   |
| `fridge:manage`             | `can("manage", "Fridge")`            | Edit or remove any resident fridge item.          |
| `static_ip:read`            | `can("read", "StaticIp")`            | View all static IP assignments.                   |
| `static_ip:manage`          | `can("manage", "StaticIp")`          | Add, edit, or revoke static IP assignments.       |
| `announcements:read_hidden` | `can("read_hidden", "Announcement")` | View admin-only and unlisted announcements.       |
| `announcements:manage`      | `can("manage", "Announcement")`      | Create, edit, and delete announcements.           |
| `achievements:read`         | `can("read", "Achievement")`         | View all achievement logs including private ones. |
| `achievements:manage`       | `can("manage", "Achievement")`       | Create, edit, and delete achievement definitions. |
| `achievements:award`        | `can("award", "Achievement")`        | Grant or revoke achievements for residents.       |
| `dispatcher:email`          | `can("send", "Email")`               | Access email dispatcher and send emails.          |
| `push:send`                 | `can("send", "Push")`                | Send web push notifications to residents.         |

### Resident Restrictions (Deny Rules)

| Restriction                | CASL Rule                            | Description                                                         |
| -------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| `!laundry:reserve`         | `cannot("reserve", "Laundry")`       | Prevent resident from booking laundry slots.                        |
| `!fridge:use`              | `cannot("use", "Fridge")`            | Prevent resident from adding or managing fridge items.              |
| `!static_ip:claim`         | `cannot("claim", "StaticIp")`        | Prevent resident from claiming static IP addresses.                 |
| `!payment_requests:submit` | `cannot("submit", "PaymentRequest")` | Prevent resident from submitting payment requests.                  |
| `!achievements:view`       | `cannot("view", "Achievement")`      | Prevent resident from viewing achievements.                         |
| `!clearance:download`      | `cannot("download", "Clearance")`    | Prevent resident from downloading their clearance PDF.              |
| `!profile:edit`            | `cannot("edit_profile", "User")`     | Prevent resident from editing their lived name, nickname, or links. |
| `!app:ban`                 | `cannot("access", "App")`            | Block user from accessing the application entirely.                 |

## Presets

| Preset                                | Permissions                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Resident (Default)**                | `[]`                                                                                                                                                                                                                                                                                                                                                              |
| **Superadmin / President**            | `*`                                                                                                                                                                                                                                                                                                                                                               |
| **Treasurer / Finance Officer**       | `transactions:read`, `transactions:create`, `transactions:update`, `transactions:delete`, `transactions:notes_private`, `receipts:issue`, `payment_requests:read`, `payment_requests:review`, `financial_report:read`, `financial_report:export`, `fees:read`, `fees:manage`, `terms:read:all`, `users:read:active_term`, `reservations:read`, `dispatcher:email` |
| **Auditor**                           | `transactions:read`, `transactions:audit`, `transactions:notes_private`, `financial_report:read`, `financial_report:export`, `payment_requests:read`, `fees:read`, `terms:read:all`, `users:read:active_term`, `reservations:read`                                                                                                                                |
| **Collector / Assistant Treasurer**   | `transactions:read:own`, `transactions:create`, `transactions:update:own`, `payment_requests:read`, `payment_requests:review`, `receipts:issue`, `users:read:active_term`, `reservations:read`                                                                                                                                                                    |
| **Secretary / Records Officer**       | `users:read:active_term`, `users:read_pii`, `users:create`, `users:update`, `reservations:read`, `reservations:manage`, `registrations:read`, `registrations:review`, `announcements:read_hidden`, `announcements:manage`, `terms:read:all`, `dispatcher:email`                                                                                                   |
| **Network / IT Officer**              | `static_ip:read`, `static_ip:manage`, `users:read:active_term`, `reservations:read`                                                                                                                                                                                                                                                                               |
| **House / Facilities Officer**        | `laundry:read`, `laundry:manage`, `fridge:read`, `fridge:manage`, `users:read:active_term`, `reservations:read`                                                                                                                                                                                                                                                   |
| **Activities / Achievements Officer** | `achievements:read`, `achievements:manage`, `achievements:award`, `announcements:read_hidden`, `announcements:manage`, `users:read:active_term`                                                                                                                                                                                                                   |

## Database Helpers (PostgreSQL RLS)

| Function                            | Purpose                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| `public.current_user_permissions()` | Returns the signed-in user's `permissions` JSONB array.                                        |
| `public.has_permission(perm)`       | Returns `TRUE` for `service_role`, `*`, exact match, or `<module>:*` wildcard.                 |
| `public.has_any_admin_permission()` | Returns `TRUE` if the user has any non-`!` permission (also aliased by `public.is_officer()`). |
| `public.is_restricted(perm)`        | Returns `TRUE` if `!<perm>` is present in the user's `permissions`.                            |
| `public.active_term_id()`           | Returns the `term_id` where `terms.is_active = TRUE`.                                          |
| `public.can_read_term(term_id)`     | Returns `TRUE` if user has `terms:read:all` or `term_id` matches `active_term_id()`.           |
