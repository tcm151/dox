# Ticket 0220: Cancel Open Checkouts

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Let members abandon any open payment or membership Checkout without waiting for automatic expiry. The action must expire only the hosted Checkout Session and must not refund a payment or cancel a completed subscription.

## Requirements
- [x] An authenticated, confirmed owner can cancel any of their open payment or subscription Checkouts from Purchase History.
- [x] The provider operation expires only the matching open Checkout Session; it cannot expire a completed session, issue a refund, or cancel an existing subscription.
- [x] Local Checkout status and membership reservation state are updated only from verified provider evidence and remain idempotent when the signed `checkout.session.expired` event is delivered.
- [x] Provider errors and uncertain outcomes are surfaced without reporting success or changing local payment state.
- [x] Purchase History groups open, pending, unresolved, and actionable items above resolved items; each item's actions appear in a separate row beneath its checkout information.
- [x] Failed Checkouts may be retried; explicitly expired Checkouts have no Retry action and appear with resolved purchases unless another pending action remains.
- [x] Automated coverage uses mocked provider responses and does not require Stripe credentials or network access.

## Tasks
- [x] Implement owner-scoped Checkout Session expiration through the payment provider and PaymentService.
- [x] Add an accessible Cancel action beside Resume for every open Checkout, with clear pending, success, and error feedback.
- [x] Group all items with pending states or available actions above resolved items, and render their action controls on a separate row.
- [x] Add focused provider/service and route-authentication coverage plus Purchase History coverage for payment and subscription Checkouts, ownership, non-open states, and uncertain provider outcomes.
- [x] Update the API and Architecture documentation.

## Notes
- This action expires an open Checkout Session only. Ticket 0200 owns cancellation of an existing membership subscription and application-initiated refunds.
- Preserve the existing verified expiry-event workflow; do not directly clear a membership reservation based on a client request.
- No schema change is expected; use the existing Checkout lifecycle and reservation fields.

## Relevant Files
- app/pages/store/purchases.vue
- app/components/store/PurchaseHistoryItem.vue
- server/api/store/purchases/[id]/expire.post.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/CheckoutManager.ts
- shared/types/payments.ts
- shared/types/requests.ts
- docs/API.md
- docs/Architecture.md
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/33-store-purchases.browser.test.ts

## Progress Log
- 2026-12-11: Completed after `yarn.cmd test --file payments.unit.test.ts` passed 116/116, `yarn.cmd test --file stripe.server.test.ts` passed 52/52, `yarn.cmd test --sequential` passed 162/162 including setup, and `yarn.cmd typecheck` passed. The route-success experiment was removed after the separate app process failed with 401 and the test-process provider mock did not apply; a provider retrieval may have been attempted with test configuration, but no successful expiration or local state transition was confirmed. The user's existing Checkout was not targeted.
- 2026-12-11: Ticket created.
