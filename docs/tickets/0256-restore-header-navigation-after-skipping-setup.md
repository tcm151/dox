# Ticket 0256: Restore Header Navigation After Skipping Setup

## Status
- State: In Progress
- Priority: High
- Next: Run the settings API and setup wizard tests. Check that the header works without a reload.

## Goal
Make the header links work as soon as an administrator skips the startup wizard, without a page reload.

## Requirements
- [ ] After the administrator closes the wizard to skip setup, a normal click on a visible header navigation button performs its expected action in the same page session, without a reload or forced click.
- [ ] Skipping still persists across a later reload, and the administrator can still reopen the wizard from Admin Settings.
- [ ] A browser regression checks the header click after the wizard closes and before any reload or direct navigation.

## Tasks
- [ ] Reproduce the reported click failure and identify which state remains active after the wizard closes.
- [x] Fix the owning close or navigation path without changing how the wizard saves or skips setup.
- [x] Extend the existing skip-and-reopen browser test to verify header navigation before reloading.

## Notes
- Ticket 0190 added the startup wizard and skip behavior. The previous browser test reloaded before exercising navigation.
- The setup endpoint returned the first query result (an array containing the updated settings record), which the client assigned to `app.admin`. Navigation reads `app.admin.access.private`, so the malformed response could break navigation until a reload fetched valid settings.
- Ticket 0255 tracks the separate token setting blocker.

## Relevant Files
- app/components/admin/SetupTutorial.vue
- app/middleware/privateAccess.global.ts
- app/utils/settings.ts
- server/utils/repos/SettingsManager.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/38-admin-setup.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-17: Fixed the setup completion response and added tests for the response and navigation without a reload. The tests have not run.
- 2026-12-17: Ticket created.
