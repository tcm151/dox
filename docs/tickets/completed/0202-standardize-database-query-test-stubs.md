# Ticket 0202: Standardize `DatabaseQuery` Test Stubs

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Use `stubDatabaseQuery` for tests that supply query results instead of running SQL. Fail on unexpected calls and keep the adapters that run queries against the test database.

## Requirements
- [x] The shared helper provides typed handlers matching the result shapes of `queryOne`, `queryOptional`, `queryAll`, `queryValue`, and `execute`.
- [x] Every query operation records its SQL, bound parameters, and transaction state for test assertions.
- [x] Calls to unconfigured operations fail explicitly; `execute` does not silently return an empty result.
- [x] Applicable result-only `DatabaseQuery` fakes use the shared helper, while isolated-database integration bridges remain separate.
- [x] Focused tests cover handler results and failures, call metadata, parameter handling, transaction state, and automatic global cleanup.

## Tasks
- [x] Audit test `DatabaseQuery` replacements and classify result stubs versus isolated-database bridges.
- [x] Align the shared helper's handler and result types with the production `DatabaseQuery` contract, and make all unconfigured operations fail explicitly.
- [x] Migrate applicable result-only local fakes to the shared helper without replacing isolated-database bridges.
- [x] Add focused unit tests for the shared helper's supported operations, call recording, parameter handling, failure behavior, and cleanup.
- [x] Run the focused helper and migrated tests, then run typecheck.

## Notes
- The stub records SQL, bound parameters, and transaction state and restores the global after each test. It records unexpected calls before throwing. A handler must return an empty result explicitly.
- Ticket 0169 kept database stubs separate from the browser and server test harnesses.

## Source Audit

- The email spool's daily-limit test now uses the shared stub. It still checks the batch size and that reaching the daily limit skips the pending-email query. Notifications and scheduled-task tests already use the stub.
- Keep the media, settings, and Stripe adapters: they run SQL against the test database. The production `DatabaseQuery` unit test supplies a connection and tests the real class.
- `queryOne` throws a 404 for `null` or `undefined`; `queryOptional` can return `undefined`. `execute` returns an array of result sets. The spool uses `queryAll` to claim mail and update status, so it no longer needs its `execute` handler.

## Relevant Files
- server/utils/repos/DatabaseQuery.ts
- tests/utils/test-database-query.ts
- tests/unit/database-query.unit.test.ts
- tests/unit/payments.unit.test.ts
- tests/sequential/05-email-spool.server.test.ts
- tests/sequential/07-notifications.server.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/unit/scheduled-task-service.unit.test.ts
- tests/parallel/media.server.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-17: The user reported the full suite and typecheck passing, including the stub unit tests and the migrated email spool test.
- 2026-12-17: Matched the production `queryOne` 404 behavior in the stub and added cases for `null` and `undefined`. The tests have not run.
- 2026-12-17: Confirmed that result-only fakes use the shared stub. Added result cases for `queryOne` and `queryAll`. Tests and typecheck have not run.
- 2026-12-17: Added coverage for recorded parameter snapshots, record conversion in array parameters, and restoration of the global database stub after a test. Test execution is still pending.
- 2026-12-17: Removed the implicit empty `execute` result and centralized call recording and missing-handler errors. Added unit cases for failed calls and explicit empty results; runtime verification is pending.
- 2026-12-17: Classified result-only stubs and database bridges, migrated the remaining local email spool result fake, and recorded the strict missing-handler contract for the next slice. Runtime verification is pending.
- 2026-12-09: Ticket created.
