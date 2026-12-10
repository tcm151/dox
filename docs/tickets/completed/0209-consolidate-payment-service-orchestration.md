# Ticket 0209: Consolidate Payment Service Orchestration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Make `PaymentService` the single application-level orchestration point for payment managers and workflows. Consolidate the responsibilities of `PaymentAdjustmentService`, `PaymentProviderLock`, `SubscriptionService`, and `PaymentProviderFactory` without merging their focused persistence responsibilities into a generic manager.

## Requirements
- [x] Payment routes, webhook handling, startup, and scheduled work use `PaymentService` as their only payment orchestration entry point.
- [x] Provider selection, construction, and installation-lock validation are coordinated through `PaymentService`, with Stripe SDK, credentials, and webhook verification remaining behind the server-side provider adapter.
- [x] Refund, cancellation, provider-adjustment, and subscription-lifecycle workflows are exposed through named `PaymentService` operations and preserve their existing authorization, transaction, idempotency, and reconciliation behavior.
- [x] Persistence managers retain clear ownership of their records and database operations; no generic workflow or SQL abstraction obscures target-specific behavior.
- [x] The provider-neutral shared contract, installation-level provider lock, provider-issued resource IDs, and Stripe test-mode-only restriction remain intact; no second provider is added.
- [x] Focused credential-free, network-independent tests cover service composition and the existing payment workflow outcomes.
- [x] No persisted-schema changes are introduced; any required storage change is proposed separately for schema-first review.

## Tasks
- [x] Trace payment route, webhook, startup, scheduled-task, and manager call paths; identify current orchestration and persistence responsibilities.
- [x] Consolidate orchestration under `PaymentService`:
  - [x] Move provider resolution, construction, provider-lock validation, and provider-backed service composition.
  - [x] Move refund, cancellation, and provider-adjustment workflows.
  - [x] Move subscription lifecycle orchestration.
- [x] Update callers to use `PaymentService` and remove the separate orchestration entry points without changing manager-owned persistence behavior.
- [x] Add focused tests for provider configuration and lock failures, refund/cancellation behavior, subscription events, and idempotent reconciliation.
- [x] Update architecture guidance and relevant API source references; validate the focused payment suites and typecheck.

## Notes
- Ticket 0208 established the provider-neutral contract and server-side Stripe boundary; preserve those invariants while moving orchestration.
- A single orchestration point does not require merging `CheckoutManager`, `RefundManager`, `CancellationManager`, `PaymentAdjustmentManager`, or `SubscriptionManager`; keep each responsible for its existing persistence work.
- Do not perform Stripe sandbox or live-provider operations as part of this ticket.

## Relevant Files
- docs/Architecture.md
- docs/API.md
- docs/tickets/completed/0208-separate-payment-provider-details-from-domain-contracts.md
- server/utils/payments/PaymentService.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/CancellationManager.ts
- server/utils/payments/SubscriptionManager.ts
- server/plugins/01.startup.server.ts
- server/api/webhooks/stripe.post.ts
- server/api/store/checkout.ts
- server/api/admin/payments/refunds.post.ts
- server/api/admin/payments/operations/
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-09: Moved verified subscription lifecycle orchestration into `PaymentService` and admin cancellation-recovery persistence into `CancellationManager`. Updated startup, webhook, and tests; removed `SubscriptionService`. Focused payment unit/server tests, `yarn.cmd typecheck`, `yarn.cmd test` (590/590), and `yarn.cmd build` passed. Fixed the stale webhook-unit provider fixture exposed by full validation. No provider operations or schema changes.
- 2026-12-09: Moved refund, cancellation, and provider-adjustment workflows into `PaymentService`; payment unit/server tests and typecheck passed.
- 2026-12-09: Moved provider resolution, construction, service composition, and installation-lock validation into `PaymentService`; payment unit/server tests and typecheck passed.
- 2026-12-09: Ticket created.
