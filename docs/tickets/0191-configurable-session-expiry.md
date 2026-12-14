# Ticket 0191: Configurable Session Expiry

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define the supported session-age bounds and how setting changes affect active sessions.

## Goal
Allow administrators to configure the maximum age of authenticated sessions while retaining a seven-day default. Reject expired sessions during authentication.

## Requirements
- [ ] Administrators can configure a supported maximum session age; fresh installs and upgraded settings default to seven days when the value is absent.
- [ ] Authentication rejects sessions older than the configured age on every protected request, and session cleanup uses the same limit.
- [ ] Changing the configured age affects existing sessions on their next authentication check.
- [ ] Invalid or out-of-range values are rejected without changing saved settings.

## Tasks
- [ ] Define the supported duration bounds and prepare the schema and migration with the seven-day default for schema-only review.
- [ ] After schema approval, add the setting to shared types, settings validation, and the administrator settings UI.
- [ ] Use the configured age for session cleanup and authentication instead of the current hard-coded duration.
- [ ] Add migration, settings-validation, and session-expiry tests for defaults, custom values, and the expiry boundary.

## Notes
- Ticket 0012 currently hard-codes a 14-day age in session cleanup and authentication.
- Ticket 0096 covers listing and revoking individual sessions; it is separate from this site-wide expiry policy.
- Assumption to verify: administrators control one site-wide duration, and changing it applies to existing sessions on their next authenticated request.

## Relevant Files
- app/pages/admin/settings.vue
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/SettingsManager.ts
- server/utils/repos/SessionManager.ts
- server/api/admin/settings/[id]/update.ts
- tests/sequential/02-migrations.server.test.ts
- tests/sequential/19-settings.server.test.ts
- tests/parallel/account-fixtures.server.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-12-04: Ticket created.
