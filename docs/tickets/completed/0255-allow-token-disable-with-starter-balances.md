# Ticket 0255: Allow Token Disable With Starter Balances

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Let administrators turn off tokens in the startup wizard or Admin Settings when no token Checkout is in progress and no paid credit is owed. Check token Checkout history instead of wallet balances.

## Requirements
- [x] With token use enabled, the startup wizard and Admin Settings can turn it off when accounts have starter tokens but no outstanding token Checkout obligations. Existing balances are preserved.
- [x] A creating or open token Checkout, or a completed token Checkout with a paid credit awaiting fulfillment, blocks the change with an actionable HTTP 409. Rejected saves persist none of the submitted settings.
- [x] The guard uses stored token Checkout records, not wallet balances or provider calls. Expired and failed Checkouts, and completed Checkouts without pending token credits, do not block disabling.
- [x] Subscription disable rules and existing payment processing, recovery, and refund behavior remain unchanged.

## Tasks
- [x] Confirm which Checkout states should block the switch before updating the guard.
- [x] Update the shared settings guard in the schema and applicable migration, preserving the transaction boundary.
- [x] Add settings and startup-wizard regressions for preserved balances, and document the guard in the API and architecture guides.
- [x] Verify fresh schema, migration upgrade and replay, and the settings and startup-wizard regressions.

## Notes
- New accounts default to 256 tokens. Previously, any positive balance on a real account blocked disabling even if there had never been a purchase. Refund and dispute records do not block on their own; the guard checks whether a token credit is still pending.
- This revises the wallet-balance rule in Ticket 0203 without adding paid-versus-earned token attribution. Ticket 0190 covers the startup wizard and its use of the shared settings workflow.

## Relevant Files
- app/components/admin/SetupTutorial.vue
- server/assets/schema.surql
- server/assets/migrations/2026.8.2.surql
- package.json
- server/utils/repos/SettingsManager.ts
- tests/sequential/01-migrations.server.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/38-admin-setup.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-17: The user reported the full suite and typecheck passing. The suite covers migration upgrade and replay, and checks checkout obligations and preserved starter balances in the settings and setup-wizard regressions.
- 2026-12-17: Added the approved Checkout guard, matched the app version to the migration, and updated the tests and docs. The migration and tests have not run.
- 2026-12-17: Ticket created.
