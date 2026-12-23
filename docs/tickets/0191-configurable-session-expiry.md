# Ticket 0191: Configurable Session Expiry

## Status
- State: In Progress
- Priority: `Medium`
- Next: Verify the migration and session policy in CI, including login cleanup and cookie expiry.

## Goal
Allow administrators to configure the maximum age of authenticated sessions while retaining a seven-day default. Reject expired sessions during authentication.

## Requirements
- [ ] Administrators can configure a supported maximum session age; fresh installs and upgraded settings default to seven days when the value is absent.
- [ ] Authentication rejects sessions older than the configured age on every protected request, and session cleanup uses the same limit.
- [ ] Changing the configured age affects existing sessions on their next authentication check.
- [ ] Invalid or out-of-range values are rejected without changing saved settings.

## Tasks
- [x] Define the supported duration bounds and prepare the schema and migration with the seven-day default for schema-only review.
- [x] After schema approval, add the setting to shared types, settings validation, and the administrator settings UI.
- [x] Use the configured age for session cleanup and authentication instead of the previous fixed duration.
- [x] Add migration, settings-validation, and session-expiry tests for defaults, custom values, and the expiry boundary.

## Notes
- Ticket 0012 originally used a fixed 14-day lifetime. The new setting accepts any valid duration from `1d` to `30d`, with a `7d` default.
- Ticket 0096 covers listing and revoking individual sessions; it is separate from this site-wide expiry policy.
- Changing the site-wide limit applies to existing sessions on their next authentication check. Age is still measured from sign-in.

## Relevant Files
- app/pages/admin/settings.vue
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/SettingsManager.ts
- server/utils/repos/SessionManager.ts
- server/utils/cookie.ts
- server/api/admin/settings/[id]/update.ts
- tests/sequential/01-migrations.server.test.ts
- tests/sequential/18-settings.server.test.ts

## Progress Log
- 2026-12-23: Approved the duration schema and wired the setting into authentication, login cleanup, and cookie expiry. Added tests for partial days, invalid settings, and existing sessions. Tests have not run.
- 2026-12-04: Ticket created.
