# Ticket 0133: Invite-Only Registration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Allow an installation to choose public, request-based, or invitation-based registration while preserving existing accounts and public browsing.

## Requirements
- [x] Public registration remains the default; public, request, and invite modes are configurable under `admin.registration`.
- [x] Request mode accepts a request without creating an account and allows an authorized admin to approve or reject it.
- [x] Invite mode requires an unexpired, email-bound, unused invitation in both the registration UI and API.
- [x] Invitation redemption is single-use and atomic with account creation, including concurrent attempts.
- [x] Authorized admins can issue, revoke, and review invitations; SMTP delivery failure revokes the invitation.
- [x] Registration lifecycle actions are recorded in `moderatorLog` rather than duplicated as actor/time fields on registration records.
- [x] Existing accounts, public browsing, and optional referral behavior remain unchanged.

## Tasks
- [x] Add registration mode settings and enforce them in the registration page and API.
- [x] Add request and invitation records, expiry behavior, and the admin management workflow.
- [x] Record invitation lifecycle actions in `moderatorLog` and keep registration records focused on current state.
- [x] Update API and architecture documentation for the registration workflows.
- [x] Validate the migration from the previous release and fresh-schema behavior.
- [x] Run the sequential tests for mode enforcement, lifecycle actions, and concurrent redemption.

## Notes
- Public registration remains the default mode.
- An invitation uses the registration record ID as its token; blank `inviteExpiry` means no expiration.
- `moderatorLog` records admin actions and invitation redemption; registration records retain workflow state and the timestamps used by the UI.
- The optional referral value remains separate from invitation access.
- Related work: Tickets 0006, 0128, and 0019. These are not prerequisites.

## Relevant Files
- app/pages/admin.vue
- app/pages/admin/users.vue
- app/pages/register.vue
- app/pages/admin/settings.vue
- app/pages/admin/registration.vue
- server/api/user/register.ts
- server/api/registration/request.ts
- server/api/registration/validate.ts
- server/api/admin/registration/
- server/assets/schema.surql
- server/assets/migrations/2026.6.7.surql
- server/assets/templates/registration-invitation.html
- server/utils/SettingsManager.ts
- server/utils/RegistrationManager.ts
- server/utils/repos/UserManager.ts
- server/utils/auth.ts
- app/utils/settings.ts
- shared/types/index.ts
- docs/API.md
- docs/Architecture.md
- tests/sequential/03-registration.server.test.ts
- tests/sequential/24-registration.browser.test.ts
- tests/sequential/02-migrations.server.test.ts
- tests/sequential/19-settings.server.test.ts
- tests/parallel/settings.browser.test.ts

## Progress Log
- 2026-11-29: Added pre-registration invitation validation and locked the account email to the invitation; typecheck, sequential tests, and build passed.
- 2026-11-29: Moved registration management behind a Users-page entry point; typecheck and focused browser tests passed.
- 2026-11-29: Added the invitation email template using the confirmation-email pattern; typecheck and sequential tests passed.
- 2026-11-29: Completed registration modes and lifecycle workflows; typecheck and all 294 integration tests passed.
- 2026-11-29: Simplified registration lifecycle tracking by recording actions in `moderatorLog`; validation remains.
- 2026-11-29: Started the first phase with public registration enabled by default and an admin control to close it; invitation workflows remain for a later phase.
- 2026-11-19: Ticket created.
