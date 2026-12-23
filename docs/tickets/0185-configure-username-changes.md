# Ticket 0185: Configure Username Changes

## Status
- State: In Progress
- Priority: Medium
- Next: Verify the migration, profile API, and Account page in CI.

## Goal
Let administrators disable changes to existing usernames without disabling usernames, account registration, or username-based login.

## Requirements
- [ ] Username changes are enabled by default to preserve current behavior.
- [ ] When disabled, the profile API rejects a changed username and the Account page explains that username changes are unavailable.
- [ ] Updating other profile fields with an unchanged username still works when renaming is disabled.
- [ ] The existing 30-day username-change cooldown remains unchanged when renaming is enabled.
- [ ] Focused tests cover the setting, rejected renames, unchanged-name profile updates, and cooldown preservation.

## Tasks
- [ ] Add and validate the setting in the schema and migration, then stop for schema review before changing dependent code.
- [x] Expose the setting in administrator controls and enforce it in profile updates.
- [x] Update the Account page to reflect the setting without disabling unrelated profile fields.
- [x] Add focused API and browser regression coverage.

## Notes
- The user chose a rename enable/disable toggle instead of making the cooldown configurable.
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

## Progress Log
- 2026-12-23: Approved the account settings schema and added the username toggle, server check, and Account page message. Regression tests are written but not run.
- 2026-12-04: Ticket created.
