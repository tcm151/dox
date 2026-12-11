# Ticket 0213: Centralize Stripe Webhook Orchestration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make `PaymentService` the single application-level orchestration entry point for verified Stripe webhook processing. Keep the route focused on HTTP transport and retain each domain manager's persistence and transaction ownership.

## Requirements
- [x] The Stripe webhook route delegates event verification and processing through one `PaymentService` operation without changing its response contract.
- [x] Subscription lifecycle, refund confirmation, provider-adjustment handling, invoice and checkout reconciliation, and token-purchase fulfillment preserve their current order and conditions.
- [x] Domain managers retain ownership of their persistence and fulfillment; `PaymentService` coordinates the workflows without composing SQL or moving transaction boundaries.
- [x] Signature verification, duplicate handling, idempotency, and existing error behavior are preserved; no provider operations are performed.
- [x] Focused webhook and payment tests, typecheck, and ticket standup pass.

## Tasks
- [x] Trace the current webhook sequence and identify existing tests for its ordering, duplicate behavior, and side effects.
- [x] Add a named `PaymentService` operation that coordinates verified webhook processing.
- [x] Update the Stripe route to delegate orchestration to that operation while retaining HTTP request and response handling.
- [x] Add or update focused tests and architecture documentation; run the required validation.

## Notes
- Ticket 0209 establishes `PaymentService` as the application-level payment orchestrator.
- Ticket 0211 keeps transaction-coupled event persistence with the owning managers; do not compose SQL into caller-owned transactions.
- Keep Stripe test-mode restrictions, signatures, and provider access unchanged. This refactor does not include sandbox validation.

## Relevant Files
- docs/Architecture.md
- docs/API.md
- server/api/webhooks/stripe.post.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentEventManager.ts
- server/utils/payments/ProductManager.ts
- server/utils/payments/SubscriptionManager.ts
- tests/unit/payments.unit.test.ts
- tests/unit/payment-webhook.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-10: Added `PaymentService.processWebhook` and reduced the Stripe route to request validation, delegation, and response construction. Verified `yarn.cmd test --file payments.unit.test.ts` (89/89), `yarn.cmd test --file payment-webhook.unit.test.ts` (3/3), `yarn.cmd test --file stripe.server.test.ts` (41/41), `yarn.cmd typecheck`, `yarn.cmd standup`, and `git diff --check HEAD -- server/utils/payments/PaymentService.ts server/api/webhooks/stripe.post.ts docs/Architecture.md tests/unit/payments.unit.test.ts`. No provider operations or schema changes.
- 2026-12-10: Ticket created.
