# Ticket 0205: Reduce Repeated Payment Adjustment Logic with Database Functions

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Reduce repeated payment workflow SQL by extracting cohesive database-owned invariants into SurrealQL functions, using the existing thread functions as prior art. Focus on repeated Checkout and invoice adjustment handling without merging intentionally distinct target-specific or provider workflows.

## Requirements
- [x] Identify repeated database logic in `PaymentAdjustmentManager`, especially provider-adjustment recording and full-credit debits, and compare it with adjacent payment managers.
- [x] Extract at least one meaningful, domain-specific repeated operation so callers no longer duplicate its implementation; keep target-specific validation and side effects explicit.
- [x] Define each function with a clear input and result contract in the current schema and a versioned migration; functions must not perform Stripe or other provider I/O.
- [x] Preserve event deduplication, full/partial refund and dispute handling, pending Checkout token cancellation, wallet sufficiency, exactly-once debits, audit records, and invoice-benefit behavior.
- [x] Validate function behavior with disposable probes against the installed SurrealDB runtime and focused payment tests, including duplicate evidence and target-specific boundary cases.
- [x] Follow the schema-first review gate: validate and present schema/migration-only changes for approval before changing callers, tests, or documentation.

## Tasks
- [x] Compare repeated SQL in payment-adjustment workflows and adjacent payment managers; select a domain operation that is substantial enough to centralize without hiding distinct workflows.
- [x] Prepare the function definitions and matching migration, then validate them with fresh-schema and migration probes.
  - [x] Define typed inputs and an explicit result shape.
  - [x] Probe Checkout and invoice cases, including duplicate evidence and debit/audit behavior.
  - [x] Stop for explicit schema and migration review before dependent implementation.
- [x] After approval, update the payment manager callers and add focused tests for preserved state transitions, idempotency, and failure cases.
- [x] Update SurrealDB guidance if the new function contract establishes a reusable project convention; run the relevant payment tests and typecheck.

## Notes
- Ticket 0198 owns uncorrelated provider-originated reversals and disputes; Ticket 0200 owns application-initiated refunds and member-requested cancellations. This ticket refactors shared database logic without changing those workflow boundaries.
- Ticket 0200's local refund and cancellation workflows are settled; its remaining sandbox acceptance is not a prerequisite for this database-function refactor.
- Existing `fn::thread_ancestors`, `fn::thread_chain`, and `fn::thread_replies` in the schema demonstrate database functions that encapsulate domain-specific query work. Avoid generic wrappers that merely move SQL or combine workflows with different invariants.
- Keep provider calls, provider-specific resource handling, and orchestration in their existing service and provider boundaries.

## Relevant Files
- docs/SurrealDB.md
- server/assets/schema.surql
- server/assets/migrations/
- server/api/thread/[id]/index.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/CancellationManager.ts
- server/utils/payments/PaymentManager.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts
- scripts/surreal-explore.mjs

## Progress Log
- 2026-12-09: Completed the shared payment SQL refactor. Focused payment tests and typecheck pass; Ticket 0200's deferred sandbox acceptance is not required for this backend scope.
- 2026-12-09: The focused payment checks now pass: `yarn.cmd test --file payments.unit.test.ts` (84/84), `yarn.cmd test --file stripe.server.test.ts` (41/41), and `yarn.cmd typecheck`. SurrealDB function guidance is updated; no provider operations were performed. Ticket 0200 remains open for sandbox validation, so this dependency stays open.
- 2026-12-09: Renamed the audit table to `paymentHistory`, trimmed existing-adjustment projections, and delegated positive-credit debit idempotency to the shared function. `yarn.cmd typecheck` passed; `yarn.cmd test --file stripe.server.test.ts` still fails on the known Checkout reservation conflict (500 instead of 409), and `yarn.cmd test --file payments.unit.test.ts` still fails the two known retry-count expectations (3 calls instead of 4).
- 2026-12-09: Centralized Checkout and invoice token debits in the shared database function and switched manager callers to it. `yarn.cmd typecheck` passed; focused payment suites still report the known retry-count and Checkout reservation transaction-conflict failures.
- 2026-12-09: Ticket created.
