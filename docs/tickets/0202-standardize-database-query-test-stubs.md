# Ticket 0202: `Standardize DatabaseQuery Test Stubs`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Specify the shared helper contract and distinguish result stubs from database bridges.`

## Goal
Make the shared `stubDatabaseQuery` helper the consistent mechanism for tests that replace `DatabaseQuery` with controlled results. The helper should make unexpected calls explicit while preserving test adapters that execute against the isolated database.

## Requirements
- [ ] The shared helper provides typed handlers matching the result shapes of `queryOne`, `queryOptional`, `queryAll`, `queryValue`, and `execute`.
- [ ] Every query operation records its SQL, bound parameters, and transaction state for test assertions.
- [ ] Calls to unconfigured operations fail explicitly; `execute` does not silently return an empty result.
- [ ] Applicable result-only `DatabaseQuery` fakes use the shared helper, while isolated-database integration bridges remain separate.
- [ ] Focused tests cover handler results and failures, call metadata, parameter handling, transaction state, and automatic global cleanup.

## Tasks
- [ ] Audit test `DatabaseQuery` replacements and classify result stubs versus isolated-database bridges.
- [ ] Align the shared helper's handler and result types with the production `DatabaseQuery` contract, and make all unconfigured operations fail explicitly.
- [ ] Migrate applicable result-only local fakes to the shared helper without replacing isolated-database bridges.
- [ ] Add focused unit tests for the shared helper's supported operations, call recording, parameter handling, failure behavior, and cleanup.
- [ ] Run the focused helper and migrated tests, then run typecheck.

## Notes
- `stubDatabaseQuery` already records SQL, bound parameters, and transaction state, and registers automatic global cleanup.
- Its `execute` handler is currently optional and defaults to an empty result; the other operations already fail when no handler is configured.
- Ticket 0169 kept database-query stubbing separate from browser/server harnesses because their responsibilities and runtime side effects differ. The media and Stripe server specs also use isolated-database bridges rather than result-only stubs.

## Relevant Files
- `server/utils/DatabaseQuery.ts`
- `tests/utils/test-database-query.ts`
- `tests/unit/database-query.unit.test.ts`
- `tests/unit/payments.unit.test.ts`
- `tests/unit/test-database-query.unit.test.ts`
- `tests/sequential/05-email-spool.server.test.ts`
- `tests/parallel/media.server.test.ts`
- `tests/parallel/stripe.server.test.ts`

## Progress Log
- 2026-12-09: Ticket created.
