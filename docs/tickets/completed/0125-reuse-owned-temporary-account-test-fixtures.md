# Ticket 0125: Reuse Owned Temporary Account Test Fixtures

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Extend existing test helpers with a small, reliable lifecycle for ordinary per-test accounts. Reduce repeated registration/authentication boilerplate without making parallel tests depend on mutable shared users.

## Requirements
- [x] Reusable temporary-account creation returns the established TSession shape and, where useful, the existing authenticated request methods.
- [x] Account identifiers and associated searchable fixture values are unique per owning test.
- [x] Teardown targets only records owned by that test, including its account/session/settings data, and runs after assertion or setup failures.
- [x] Created users remain ordinary and unconfirmed by default; tests explicitly opt into any different fixture state they require.
- [x] Content-filter and profile-privacy specs use the helper without weakening their API assertions or mixing cleanup responsibility.
- [x] The standard runner, named seeded sessions, browser fixtures, and sequential/parallel phase boundaries remain unchanged.
- [x] Fixture failure, cleanup, and concurrent ownership cases have appropriate coverage; rate-limit tests retain control over the client identity under test.

## Tasks
- [x] Inventory repeated temporary-account registration, authentication, session types, and cleanup code against existing test-server helpers.
- [x] Expose the smallest reusable account/session lifecycle through the current test utilities.
- [x] Keep test-specific content cleanup explicit instead of introducing a broad database-reset or fixture-pool mechanism.
- [x] Migrate the content-filter and profile-privacy test examples first.
- [x] Verify cleanup after failures and isolation under the standard parallel runner in an execution-enabled environment.

## Notes
- Both specs still define a local account type and repeat registration followed by profile authentication. `TSession` now pairs an authenticated `Profile` with the access token; a reusable helper must return that shape, not the public `User` shape.
- tests/utils/test-server.ts already owns named sessions, authenticated request wrappers, unique client addresses, and response-status helpers; build on it rather than creating another harness.
- Completed Tickets 0054 and 0056 establish the runner and conventions.
- This is a developer-facing fixture reuse improvement, not a claim that the inspected tests currently fail. Ticket 0118 separately tracks recorded runtime validation gaps.

## Relevant Files
- tests/utils/test-server.ts
- tests/utils/test-sessions.ts
- tests/utils/browser-fixtures.ts
- tests/parallel/filters.server.test.ts
- tests/parallel/privacy.server.test.ts
- docs/Contributing.md

## Progress Log
- 2026-11-30: `yarn.cmd typecheck` passed; `yarn.cmd test --file filters.server.test.ts` passed (12/12), `yarn.cmd test --file privacy.server.test.ts` passed (9/9), and `yarn.cmd test --server` passed (227/227). The concurrent fixture test verified unique ordinary/unconfirmed accounts, owned-record cleanup, idempotent cleanup, and preservation of the other account.
- 2026-11-30: Started the account lifecycle helper, migrated both target specs, and added concurrent ownership coverage. Validation is pending.
- 2026-11-17: Ticket created from the developer consistency review. The test runner and fixture lifecycle were not executed.
