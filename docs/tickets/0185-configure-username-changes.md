# Ticket 0185: Configure Username Changes

## Status
- State: In Progress
- Priority: Medium
- Next: Verify the migration, settings and profile APIs, and Admin Settings and Account pages in CI.

## Goal
Let administrators disable changes to existing usernames or set how long people must wait between changes. Keep account registration and username-based login unchanged.

## Requirements
- [ ] Username changes are enabled by default to preserve current behavior.
- [ ] When disabled, the profile API rejects a changed username and the Account page explains that username changes are unavailable.
- [ ] Updating other profile fields with an unchanged username still works when renaming is disabled.
- [ ] The cooldown defaults to 30 days and accepts SurrealDB durations from `1h` to `1y`, inclusive.
- [ ] The current cooldown applies from the last recorded username change, including changes made before the setting was updated.
- [ ] Focused tests cover cooldown validation and persistence, rejected and allowed renames, unchanged-name profile updates, and migration replay.

## Tasks
- [ ] Add and validate the setting in the schema and migration, then stop for schema review before changing dependent code.
- [x] Expose the setting in administrator controls and enforce it in profile updates.
- [x] Update the Account page to reflect the setting without disabling unrelated profile fields.
- [x] Add focused API and browser regression coverage.
- [ ] Verify the configurable cooldown and migration replay in CI.

## Notes
- Usernames remain account identifiers; this setting does not remove them or change login.
- Ticket 0183 separately adds display names.

## Relevant Files
- server/api/profile/update.ts
- app/pages/profile/account.vue
- app/pages/admin/settings.vue
- server/utils/repos/UserManager.ts
- shared/types/index.ts
- server/utils/repos/SettingsManager.ts
- server/assets/schema.surql
- server/assets/migrations/
- tests/sequential/01-migrations.server.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/20-account.browser.test.ts

## Progress Log
- 2026-12-23: Raised the minimum cooldown to one hour and updated the regression coverage for that boundary.
- 2026-12-23: Added the configurable cooldown to Admin Settings, migration, and profile rename enforcement. Added regression coverage; CI verification is pending.
- 2026-12-23: Approved the account settings schema and added the username toggle, server check, and Account page message. Regression tests are written but not run.
- 2026-12-04: Ticket created.
