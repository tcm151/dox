# Ticket 0210: Add Readable Backend HTTP Error Helper

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Provide a concise server-side `httpError(statusCode, message)` helper for constructing HTTP errors. Use it to reduce repeated `createError` boilerplate in backend managers and endpoints without changing their behavior.

## Requirements
- [x] A server-side `httpError(statusCode: number, message: string)` helper creates an H3-compatible error with the requested status code and message.
- [x] Applicable backend managers and endpoints use the helper where they only need to set the status code and message; errors requiring additional options retain their existing construction.
- [x] Focused tests verify that thrown helper errors preserve their status code and message, and that migrated callsites retain their existing HTTP behavior.
- [x] Required route parameters are validated by a helper that rejects missing or whitespace-only values with a 400 error naming the parameter, and returns the original nonblank value.

## Tasks
- [x] Add `httpError` under `server/utils/`, backed by H3 error construction.
- [x] Review backend `createError` callsites and replace simple status/message boilerplate where it improves readability, including the configuration errors in `PaymentService`.
- [x] Extend the existing HTTP-error unit tests to cover the helper and representative migrated behavior.
- [x] Add `requireParameter(event, "name"): string` to validate route parameters before endpoint logic uses them.

## Notes
- Keep this helper server-side; client-side HTTP error reading and display are separate concerns.
- Preserve existing status codes, messages, control flow, and custom error options.
- Ticket 0209 consolidated payment orchestration; this ticket only standardizes error construction and should not reopen that workflow.

## Relevant Files
- server/utils/httpError.ts
- server/utils/
- server/api/
- server/utils/payments/PaymentService.ts
- tests/unit/http-errors.unit.test.ts

## Progress Log
- 2026-12-14: The full suite passed 675/675; all requirements and focused helper coverage are complete.
- 2026-12-09: Ticket created.
