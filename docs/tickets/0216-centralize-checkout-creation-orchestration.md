# Ticket 0216: Centralize Checkout Creation Orchestration

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Move token and membership checkout preparation plus provider-session creation behind named PaymentService operations.`

## Goal
Make `PaymentService` the orchestration entry point for creating token and membership checkouts. Keep HTTP validation and capability checks in the routes, and keep server-owned snapshot preparation in each focused purchase workflow.

## Requirements
- [ ] The token checkout route calls one `PaymentService` operation instead of composing `ProductPurchaseWorkflow` and provider checkout creation.
- [ ] The membership checkout route calls one `PaymentService` operation instead of composing `SubscriptionPurchaseWorkflow` and provider checkout creation.
- [ ] The purchase workflows retain their distinct catalog validation and immutable checkout-snapshot responsibilities; the routes retain authentication, validation, and capability gates.
- [ ] Checkout response shapes, pricing, wallet-capacity rules, membership reservation behavior, and error handling remain unchanged.
- [ ] No schema or provider changes are introduced; focused payment tests, typecheck, and standup pass.

## Tasks
- [ ] Trace both checkout routes, purchase workflows, PaymentService methods, and existing tests.
- [ ] Add named PaymentService operations that coordinate each workflow with the existing provider checkout path.
- [ ] Update both routes and add focused tests for token and membership checkout creation.
- [ ] Update architecture/API source guidance and run focused validation.

## Notes
- Ticket 0209 establishes `PaymentService` as the application-level payment orchestrator.
- Tickets 0214 and 0215 centralize retry and admin recovery orchestration; this ticket is limited to initial checkout creation.
- Keep token and membership purchase policies separate; do not merge their workflows or catalog validation.

## Relevant Files
- docs/API.md
- docs/Architecture.md
- server/api/store/checkout.ts
- server/api/store/subscriptions/checkout.post.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- server/utils/payments/SubscriptionPurchaseWorkflow.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-10: Ticket created after review found both checkout routes still compose purchase preparation with PaymentService provider creation.
