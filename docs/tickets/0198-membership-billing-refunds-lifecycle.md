# Ticket 0198: Membership Billing, Refunds, and Lifecycle

## Status
- State: `In Progress`
- Priority: `Medium`
- Next: Validate `token_stipend` benefit details by type.

## Goal
Implement the approved recurring membership stipend, cancellation, refund, and reversal policies. Keep benefits token-only and make every payment effect traceable to verified provider state.

## Requirements
- [x] A signature-verified Stripe subscription is linked to its stored subscription-mode Checkout and owner. Each invoice is stored once by the local subscription and provider invoice ID, keeps its historical billing period, and only a verified paid invoice updates the subscription's current effective window; failed invoices never extend it.
- [x] A signature-verified paid Stripe invoice matched to its stored subscription and owner grants one idempotent `token_stipend` `subscriptionBenefit`; checkout completion and failed invoices grant nothing.
- [x] Stipends are 236 tokens weekly, 1,024 monthly, or 12,288 yearly, rounded per invoice without fractional carry; a grant that would exceed the 65,536 wallet cap is skipped and reported without queuing.
- [ ] Token stipend details are validated for the `token_stipend` benefit type; other benefit types are not implemented in this ticket.
- [ ] Member and admin refund flows support one-time token purchases and every successful membership invoice within 48 hours, only when the total wallet balance covers the full credited amount; the refund debits that amount, and an insufficient balance prevents a voluntary refund.
- [ ] Cancellation within 48 hours of a successful invoice takes effect immediately with a full refund when the wallet covers the credited amount. If the wallet cannot cover it, deny the refund but schedule cancellation for the end of the paid interval; cancellations after 48 hours also take effect at period end, with benefits retained until expiry.
- [ ] Confirmed provider reversals debit the related token credit when the wallet can cover it; otherwise they enter admin review without creating a negative balance, and admin review is required before changing membership status or future stipend eligibility.
- [ ] Member status and cancellation controls and the corresponding admin review workflow are authorized, auditable, and do not add paid-content roles or other benefits.
- [ ] Membership checkout returns and history do not present token-purchase status or recovery actions; membership state is shown only from verified lifecycle records.
- [ ] Retries, duplicate or out-of-order events, refunds, and wallet changes are idempotent and covered by credential-free tests.
- [ ] The workflow remains Stripe test-mode-only, with operator guidance and sandbox lifecycle validation documented before release.

## Tasks
- [x] Define and review generic subscription, invoice, and per-invoice benefit states and schema; defer payment-adjustment records.
- [x] Implement verified subscription and invoice persistence, interval stipends, wallet-cap handling, and idempotency.
- [x] Transition subscriptions to overdue after `expiresAt` when no successful renewal has extended the paid window; wait for provider confirmation before marking a scheduled cancellation as canceled.
- [ ] Validate stored `token_stipend` details before applying the benefit.
- [ ] Implement member/admin refund and cancellation workflows for one-time purchases and recurring memberships.
- [ ] Implement provider reversal handling and an admin review workflow for insufficient token balances.
- [ ] Add member status/cancellation UI and admin review controls with focused browser coverage.
- [ ] Add membership-specific checkout return and history handling.
- [ ] Update API and Hosting documentation and validate declined payment, authentication-required payment, cancellation, renewal, and renewal-failure flows in a Stripe sandbox with test values and Billing test clocks.

## Notes
- Implements the approved policies in Ticket 0165. Current membership benefits remain limited to tokens; paid-content roles and Stripe Connect are separate scope.
- `subscription` is linked to one Checkout; provider identity and subscription ID live on that Checkout. Each generic `subscriptionInvoice` stores the provider invoice ID and its historical billing period. The subscription's `startsAt` and `expiresAt` are the current effective-window snapshot.
- `subscriptionBenefit` is unique per invoice and benefit type and has flexible details; application code must validate details by type. Only `token_stipend` is in scope here. `purchaseHistory` remains an audit trail, not canonical invoice or benefit state.
- A failed renewal leaves an active subscription active through its current paid window; it becomes overdue after `expiresAt` only if no payment succeeds. Scheduled cancellation remains active through expiry, and `canceledAt` records actual cancellation.
- The `paymentAdjustment` table and adjustment records are deferred; refund and reversal behavior remains pending in this ticket. `updatedAt` is unset on creation and set only on later mutations.
- A clean upgrade from `v2026.7.1` needs no manual pre-migration SQL; the unreleased `2026.7.2` migration contains the schema changes. An installation that already applied an intermediate draft is local development drift, not a migration baseline.
- `GET /api/store/purchases` currently includes subscription-mode Checkout records; membership-specific history and return handling must not treat them as token purchases.
- Do not use live Stripe credentials, live provider resources, or real payment details.

## Relevant Files
- docs/tickets/0165-recurring-community-memberships.md
- docs/API.md
- docs/Hosting.md
- shared/types/payments.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/api/webhooks/stripe.post.ts
- server/plugins/01.startup.server.ts
- server/utils/payments/PaymentManager.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- server/utils/payments/SubscriptionService.ts
- server/utils/payments/SubscriptionManager.ts
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/SubscriptionPurchaseWorkflow.ts
- app/pages/store/subscriptions.vue
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/25-store.browser.test.ts

## Progress Log
- 2026-12-08: Moved Stripe event classification and resource normalization into `StripePaymentProvider`, kept membership lifecycle rules in `SubscriptionService`, and removed `PurchaseManager` so `ProductPurchaseWorkflow` owns token fulfillment and retries. Updated webhook and startup call sites. Verified with `yarn.cmd test --file payments.unit.test.ts` (55/55), `yarn.cmd test --file stripe.server.test.ts` (24/24), and `yarn.cmd typecheck`.
- 2026-12-08: Separated provider lifecycle interpretation and notification orchestration into `SubscriptionService`, leaving `SubscriptionManager` responsible for subscription/invoice reads and atomic persistence. Verified with `yarn.cmd test --file stripe.server.test.ts` (24/24) and `yarn.cmd typecheck`.
- 2026-12-08: Implemented verified subscription and invoice persistence, paid-only idempotent token stipends, wallet-cap skips and notifications, overdue transitions, and provider-confirmed cancellation. Verified with `yarn.cmd test --file stripe.server.test.ts` (24/24) and `yarn.cmd typecheck`. Refunds, reversals, member/admin controls, membership-specific history, Hosting guidance, and Stripe sandbox lifecycle validation remain open.
- 2026-12-08: Confirmed renewal-failure timing: keep the current subscription active through `expiresAt`; set it overdue only if no renewal succeeds by then.
- 2026-12-08: Aligned Checkout types and queries with the nested provider schema, made `updatedAt` optional, and split one-time from subscription Checkout completion. Verified with `yarn test --file payments.unit.test.ts` (49/49), `yarn test --file stripe.server.test.ts` (22/22), and `yarn typecheck`.
- 2026-12-08: Reviewed and approved the generic subscription, invoice, and benefit schema. Fresh-schema and `v2026.7.1` upgrade probes confirmed `updatedAt` remains unset on creation and is set on mutation; no manual pre-migration SQL is needed for the clean upgrade path. Payment-adjustment records remain deferred.
- 2026-12-08: Clarified that cancellation still proceeds at the end of the paid interval when a refund request in the 48-hour window is denied for insufficient wallet balance.
- 2026-12-08: Ticket created.
