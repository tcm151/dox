# Ticket 0211: Extract Payment Event Persistence Manager

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Separate provider-event ledger persistence and independent event-history reads from checkout and adjustment persistence. Preserve atomic transaction ownership for coupled checkout and adjustment workflows.

## Requirements
- [x] `PaymentEventManager` owns standalone verified-event persistence, duplicate-delivery recognition, and independent checkout/invoice event-history queries.
- [x] Event writes coupled to checkout state changes and target-specific adjustment linking remain in their owning manager transactions; do not introduce SQL composition into caller-owned transactions.
- [x] Checkout status-transition history is written by the approved schema event only, without duplicate explicit history writes from `CheckoutManager`.
- [x] Focused, credential-free tests cover duplicate delivery, event-history reads, and checkout status-transition history; no provider operations are performed.
- [x] Update architecture and API source references, and revise Ticket 0206's event recommendation to reflect the approved narrow implementation.

## Tasks
- [x] Move standalone event persistence, duplicate recognition, and independent history queries into `PaymentEventManager`; update `PaymentService` callers.
- [x] Remove explicit checkout status-history writes while preserving transaction-coupled provider-event inserts and checkout transitions.
- [x] Add focused tests for the extracted manager behavior and schema-owned checkout status history.
- [x] Update architecture, API source references, and Ticket 0206 with the final boundary and verified results.

## Notes
- Ticket 0206 reviewed payment event opportunities. After a disposable schema/migration probe and explicit user approval, a narrow checkout status-history event is accepted; keep provider I/O, authorization, wallet/benefit changes, and adjustment workflows explicit.
- Ticket 0209 keeps `PaymentService` as the application orchestration point; this ticket only separates event-ledger persistence and read responsibilities.
- The schema-first phase has been reviewed and approved. Transaction-coupled event inserts and target-specific event linking remain in their current owning managers for now.

## Relevant Files
- docs/Architecture.md
- docs/API.md
- docs/tickets/completed/0206-review-payment-simplification-and-surrealdb-events.md
- server/assets/schema.surql
- server/assets/migrations/2026.7.2.surql
- server/utils/payments/PaymentEventManager.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/PaymentService.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-10: Completed. Fresh-schema and v2026.7.1-to-2026.7.2/replay probes passed. `yarn.cmd test --file payments.unit.test.ts` passed (86/86), `yarn.cmd test --file stripe.server.test.ts` passed (41/41), `yarn.cmd typecheck` passed, and `git diff --check` passed. No Stripe provider operations were performed.
- 2026-12-10: Ticket created.
