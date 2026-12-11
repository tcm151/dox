# Ticket 0195: Synchronize Stripe Transactions and Subscriptions

## Status
- State: `Deferred`
- Priority: `Low`
- Next: `Reassess when post-release developer reconciliation tooling is prioritized.`

## Goal
Provide developers with a read-only operational view of PaymentIntents and provider subscriptions from the configured test-mode Stripe account. Synchronized snapshots are for reconciliation only and never become canonical purchase, invoice, or membership state.

## Requirements
- [ ] A developer-authorized Store payments view displays minimized PaymentIntent and provider-subscription snapshots without exposing account-wide provider data to ordinary users or changing purchase/membership state.
- [ ] A manual reconciliation imports account history with pagination and is safe to repeat without duplicate records.
- [ ] Signature-verified webhook events update only the operational snapshots, including cancellation or termination so inactive provider subscriptions no longer appear active; they do not trigger fulfillment, token changes, membership entitlements, refunds, or cancellation workflows.
- [ ] Reconciliation and webhook processing use only the configured Stripe test-mode account; live-mode data is rejected.
- [ ] Persisted summaries omit customer identity and payment-method details, and the UI shows the last reconciliation status and time.
- [ ] Focused tests cover pagination, repeat reconciliation, webhook updates, access control, and test-mode enforcement.

## Tasks
- [ ] Add persisted, minimized transaction, subscription, and synchronization records with an upgrade migration.
- [ ] Add paginated Stripe retrieval and idempotent upserts for PaymentIntents and subscription state.
- [ ] Add developer-authorized read and manual-reconciliation endpoints.
- [ ] Update synchronized records from verified Stripe webhook events.
- [ ] Add privileged transaction history, active subscriptions, and reconciliation status under Store.
- [ ] Add focused server and browser coverage for reconciliation and synchronized status changes.

## Notes
- This is a deferred developer-operations read model, not a second payment lifecycle. Do not implement checkout, fulfillment, invoice-benefit, refund, cancellation, or membership-entitlement behavior here.
- The repository's Stripe integration is per-installation and test-mode only; this ticket does not add Stripe Connect account support.
- Retain provider-subscription status changes needed to remove canceled or ended subscriptions from the active view. These provider snapshots do not determine the app's canonical membership status.
- This developer-authorized reconciliation view is independent of Ticket 0201's user-facing sales and token-use settings; disabling those features must not hide operational diagnostics.
- Payment-related UI belongs under Store. Keep account-wide reconciliation developer-authorized; do not recreate a Developer Payments page.

## Relevant Files
- app/pages/store/payments.vue
- server/api/webhooks/stripe.post.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/payments.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/store-payments.browser.test.ts

## Progress Log
- 2026-12-11: User confirmed this as a post-release follow-up for the initial self-hosted release because it is a deferred, read-only developer reconciliation view and does not participate in payment fulfillment or canonical membership state.
- 2026-12-09: Narrowed this ticket to read-only provider reconciliation and made the verified membership lifecycle in Ticket 0198 its sole unfinished prerequisite.
- 2026-12-07: Ticket created.
