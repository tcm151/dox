# Ticket 0195: Synchronize Stripe Transactions and Subscriptions

## Status
- State: `Deferred`
- Priority: `Low`
- Next: `Start implementation after Tickets 0165 and 0170 are complete.`

## Dependencies
- [0165](../0165-recurring-community-memberships.md): Subscription synchronization should follow the finalized membership and subscription lifecycle.
- [0170](../0170-store-purchase-and-reward-accounting.md): Defer account-wide payment history until the one-time store purchase lifecycle is complete.

## Goal
Let developers reconcile the configured test-mode Stripe account's PaymentIntent history and view active subscriptions in the app, with subsequent verified webhook updates keeping local records current.

## Requirements
- [ ] Developer-only Payments UI displays all synchronized PaymentIntents and their statuses, plus currently active subscriptions.
- [ ] A manual reconciliation imports account history with pagination and is safe to repeat without duplicate records.
- [ ] Signature-verified webhook events update synchronized payment and subscription state, including cancellation or termination so inactive subscriptions no longer appear active.
- [ ] Reconciliation and webhook processing use only the configured Stripe test-mode account; live-mode data is rejected.
- [ ] Persisted summaries omit customer identity and payment-method details, and the UI shows the last reconciliation status and time.
- [ ] Focused tests cover pagination, repeat reconciliation, webhook updates, access control, and test-mode enforcement.

## Tasks
- [ ] Add persisted, minimized transaction, subscription, and synchronization records with an upgrade migration.
- [ ] Add paginated Stripe retrieval and idempotent upserts for PaymentIntents and subscription state.
- [ ] Add developer-authorized read and manual-reconciliation endpoints.
- [ ] Update synchronized records from verified Stripe webhook events.
- [ ] Extend the Developer Payments UI with transaction history, active subscriptions, and reconciliation status.
- [ ] Add focused server and browser coverage for reconciliation and synchronized status changes.

## Notes
- This is intentionally deferred until Tickets 0165 and 0170 complete; do not implement it as part of the current checkout and store work.
- The repository's Stripe integration is per-installation and test-mode only; this ticket does not add Stripe Connect account support.
- Retain subscription status changes needed to remove canceled or ended subscriptions from the active view, while displaying only active subscriptions.

## Relevant Files
- app/pages/developer/payments.vue
- server/api/webhooks/stripe.post.ts
- server/utils/PaymentManager.ts
- server/utils/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/payments.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/developer.browser.test.ts

## Progress Log
- 2026-12-07: Ticket created.
