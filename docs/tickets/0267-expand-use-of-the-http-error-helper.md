# Ticket 0267: Expand Use of the HTTP Error Helper

## Status
- State: Planned
- Priority: Medium
- Next: Audit remaining server-side `createError` calls, starting with the catch-all API route.

## Goal
Use `httpError(statusCode, message)` for more simple server errors without changing what callers receive.

## Requirements
- [ ] Server call sites use `httpError` when it can reproduce the existing response without losing error details.
- [ ] Migrated errors keep their status codes, status messages, and response body messages. Errors with distinct messages, structured data, or other custom options keep their existing construction.
- [ ] Focused tests verify the response for an unmatched API path and representative migrated call sites.

## Tasks
- [ ] Review remaining `createError` calls in server routes and utilities for equivalent helper calls.
- [ ] Check the catch-all route's current response and convert it only if the helper preserves its HTTP 400 response and error text. Migrate other equivalent calls.
- [ ] Add or update focused tests to confirm the response fields are unchanged.

## Notes
- Follow-up to Ticket 0210. The catch-all route currently returns HTTP 400 with the status text "There is nothing here." Changing it to 404 is out of scope.

## Relevant Files
- server/api/[...].ts
- server/routes/
- server/utils/httpError.ts
- server/utils/repos/RequestValidator.ts
- tests/unit/http-errors.unit.test.ts

## Progress Log
- 2026-12-18: Ticket created.
