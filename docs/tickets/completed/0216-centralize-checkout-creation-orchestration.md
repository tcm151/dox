# Ticket 0216: Centralize Checkout Creation Orchestration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make `PaymentService` the orchestration entry point for creating token and membership checkouts. Keep HTTP validation and capability checks in the routes, and keep server-owned snapshot preparation in each focused purchase workflow.

## Requirements
- [x] The token checkout route calls one `PaymentService` operation instead of composing `ProductManager` preparation with provider checkout creation.
- [x] The membership checkout route calls one `PaymentService` operation instead of composing `SubscriptionManager` preparation with provider checkout creation.
- [x] `ProductManager` and `SubscriptionManager` retain their distinct catalog validation and immutable checkout-snapshot responsibilities; the routes retain authentication, validation, and capability gates.
- [x] Checkout response shapes, pricing, wallet-capacity rules, membership reservation behavior, and error handling remain unchanged.
- [x] No schema or provider changes are introduced; focused payment tests, typecheck, and standup pass.

## Tasks
- [x] Trace both checkout routes, their managers, PaymentService methods, and existing tests.
- [x] Add named PaymentService operations that coordinate each workflow with the existing provider checkout path.
- [x] Update both routes and add focused tests for token and membership checkout creation.
- [x] Update architecture/API source guidance and run focused validation.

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
- server/utils/payments/ProductManager.ts
- server/utils/payments/SubscriptionManager.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-10: Centralized initial token and membership checkout orchestration in `PaymentService`; routes retain authentication, validation, and capability gates. Updated API and Architecture guidance. `yarn test --file payments.unit.test.ts` (95/95), `yarn test --file stripe.server.test.ts` (42/42), `yarn typecheck`, and `yarn standup` passed.
- 2026-12-10: Ticket created after review found both checkout routes still compose purchase preparation with PaymentService provider creation.
