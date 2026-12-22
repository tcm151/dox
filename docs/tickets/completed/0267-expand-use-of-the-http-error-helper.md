# Ticket 0267: Expand Use of the HTTP Error Helper

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Use `httpError(statusCode, message)` for more simple server errors without changing what callers receive.

## Requirements
- [x] Server call sites use `httpError` when it can reproduce the existing response without losing error details.
- [x] Migrated errors keep their status codes and message fields, except for the approved wording change below. Errors with distinct messages, structured data, or other custom options keep their existing construction.
- [x] Focused tests verify the unmatched API response and that protected images return a generic `404` without exposing the access restriction.

## Tasks
- [x] Review remaining `createError` calls in server routes and utilities for equivalent helper calls.
- [x] Check the catch-all route's current response and convert it only if the helper preserves its HTTP 400 response and error text. Migrate other equivalent calls.
- [x] Add or update focused tests to confirm the response fields are unchanged.

## Notes
- Follow-up to Ticket 0210. The catch-all route currently returns HTTP 400 with the status text "There is nothing here." Changing it to 404 is out of scope.
- Keep the catch-all's `statusText` constructor: the helper would replace its empty JSON `message` with the status text.

## Relevant Files
- server/api/[...].ts
- server/api/webhooks/stripe.post.ts
- server/routes/
- server/utils/httpError.ts
- server/utils/payments/
- server/utils/repos/MediaManager.ts
- server/utils/repos/PublicationAccessManager.ts
- server/utils/repos/RequestValidator.ts
- tests/parallel/drafts.server.test.ts
- tests/parallel/logging.server.test.ts
- tests/sequential/21-publication.server.test.ts
- tests/unit/http-errors.unit.test.ts

## Progress Log
- 2026-12-22: Pipeline run 64 on `96848ac3` passed both typechecks, the production build, and the unit and server tests covering the unmatched API response, protected-image `404`, logging, and payment regressions. Closed.
- 2026-12-21: Pipeline run 60 passed typechecks, build, and unit tests on `a7e5520c`. The protected-image response case was in the sequential server phase, which reported only the post-alert fixture failure. The run did not reach the parallel response, logging, and payment coverage.
- 2026-12-21: Shortened the unverified cancellation message after an invoice refund to keep the helper call on one line. The `502` and guidance to check cancellation before retrying are unchanged. Tests not run.
- 2026-12-21: Finished the server audit and converted the equivalent payment and webhook errors. Kept direct constructors where the message fields differ or extra options are required. No additional regression cases; tests not run.
- 2026-12-21: Kept the extra response assertions for the catch-all and protected-image errors only. Retained the existing status-only checks for staged-audio ownership and denied comments. Tests not run.
- 2026-12-21: Audited the remaining non-payment routes and utilities. Migrated the two equivalent publication-access errors and added response assertions for rejected comments and protected images. Tests not run.
- 2026-12-21: Kept the catch-all response unchanged and migrated the two equivalent staged-audio errors. Added response assertions for both paths and clarified the error helper guidance. Tests not run.
- 2026-12-18: Ticket created.
