# Ticket 0198: Membership Lifecycle and Provider-Originated Reversals

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Implement the verified membership subscription and invoice lifecycle, plus handling and review of provider-originated refunds, reversals, and disputes that are not correlated to an application-initiated refund operation. Keep benefits token-only. Ticket 0200 owns application-initiated voluntary refunds and member-requested cancellations, including their provider calls, correlated outcomes, and recovery.

## Requirements
- [x] A signature-verified Stripe subscription is linked to its stored subscription-mode Checkout and owner. Each invoice is stored once by the local subscription and provider invoice ID, keeps its historical billing period, and only a verified paid invoice updates the subscription's current effective window; failed invoices never extend it.
- [x] A signature-verified paid Stripe invoice matched to its stored subscription and owner grants one idempotent `token_stipend` `subscriptionBenefit`; checkout completion and failed invoices grant nothing.
- [x] Stipends are 236 tokens weekly, 1,024 monthly, or 12,288 yearly, rounded per invoice without fractional carry; a grant that would exceed the 65,536 wallet cap is skipped and reported without queuing.
- [x] Token stipend details are validated for the `token_stipend` benefit type; other benefit types are not implemented in this ticket.
- [x] A unique Checkout reservation prevents a second membership Checkout for the same user, provider, and offer while the Checkout is creating/open or complete but not yet linked, or while its subscription is pending, active, or overdue. Concurrent attempts cannot acquire the same reservation, and failed/expired Checkouts or verified cancellation release it for repurchase.
- [x] Verified provider-originated refunds or reversals for one-time token purchases and membership invoices that are not correlated to a Ticket 0200 voluntary refund operation debit the full related token credit when the wallet can cover it; otherwise they enter provider-reversal admin review without creating a negative balance. Partial provider-originated refunds and disputes enter admin review without automatic debit. An admin may debit only the full related credit when the wallet can cover it or resolve with no debit; review does not change membership status or future stipend eligibility.
- [x] Read-only membership status/history is derived from verified lifecycle records.
- [x] Admin review controls for uncorrelated provider-originated reversals and disputes are authorized and auditable; voluntary refund recovery and member-requested cancellation actions remain in Ticket 0200.
- [x] Membership Checkout history supports resuming open and retrying failed/expired sessions without presenting token-credit status; membership state is shown only from verified lifecycle records.
- [x] Retries, duplicate or out-of-order events, and wallet changes are idempotent and covered by credential-free tests.
- [x] The workflow remains Stripe test-mode-only, and operator setup and approved policy guidance are documented.
- [x] Stripe sandbox validation covers declined payment, authentication-required payment, cancellation, renewal, and renewal failure using test values and Billing test clocks.

## Tasks
- [x] Define and review subscription, invoice, per-invoice benefit, and provider-adjustment states and schema; keep voluntary refund operation records in Ticket 0200.
- [x] Implement verified subscription and invoice persistence, interval stipends, wallet-cap handling, and idempotency.
- [x] Transition subscriptions to overdue after `expiresAt` when no successful renewal has extended the paid window; wait for provider confirmation before marking a scheduled cancellation as canceled.
- [x] Validate stored `token_stipend` details before applying the benefit.
- [x] Prevent duplicate membership Checkouts for the same user and offer with a persistent unique reservation, including concurrent requests, while allowing repurchase after cancellation, failure, or expiry.
- [x] Implement provider-originated reversal handling and admin review for verified reversals not correlated to a Ticket 0200 voluntary refund operation.
- [x] Add authorized, auditable admin review controls for uncorrelated provider-originated reversals and disputes with focused browser coverage; leave voluntary refund recovery and member cancellation actions to Ticket 0200.
- [x] Add membership-specific checkout return and history handling.
  - [x] Keep token-delivery status and token-only recovery controls off subscription Checkout rows.
  - [x] Use membership-specific return copy that distinguishes Checkout payment verification from invoice-based benefits.
  - [x] Add member status and history from verified lifecycle records.
- [x] Update the API inventory with verified membership lifecycle behavior and ownership boundaries.
- [x] Document the approved refund/reversal policy and Stripe test-mode setup in Hosting.
- [x] Add membership-specific operator guidance for Billing test clocks.
- [x] Validate declined payment, authentication-required payment, cancellation, renewal, and renewal-failure flows in a Stripe sandbox with test values and Billing test clocks.

## Notes
- Implements the approved policies in Ticket 0165. Current membership benefits remain limited to tokens; paid-content roles and Stripe Connect are separate scope.
- `subscription` is linked to one Checkout; provider identity and subscription ID live on that Checkout. Each generic `subscriptionInvoice` stores the provider invoice ID and its historical billing period. The subscription's `startsAt` and `expiresAt` are the current effective-window snapshot.
- Subscription Checkouts reserve their offer with `checkout.reservation`, protected by a unique index on user, provider, and offer. Keep the reservation through creating/open Checkouts and pending/active/overdue memberships; release it on failure, expiry, or verified cancellation.
- `subscriptionBenefit` is unique per invoice and benefit type and has flexible details; application code must validate details by type. Only `token_stipend` is in scope here. `paymentHistory` remains an audit trail, not canonical invoice or benefit state.
- A failed renewal leaves an active subscription active through its current paid window; it becomes overdue after `expiresAt` only if no payment succeeds. Scheduled cancellation remains active through expiry, and `canceledAt` records actual cancellation.
- Boundary with Ticket 0200: this ticket owns verified membership subscription/invoice lifecycle and provider-originated reversal/dispute handling only when the event is not correlated to a local voluntary refund operation. Ticket 0200 owns member/admin-initiated voluntary refund operations and member-requested cancellations, including outbound provider calls, correlated outcomes, durable retry/recovery state, and action controls. A correlated provider outcome must reconcile through that operation and must not create another reversal debit or review case here. Verified provider cancellation events still update canonical membership lifecycle under this ticket. `updatedAt` is unset on creation and set only on later mutations.
- Stripe events are asynchronous, can be duplicated, and are not guaranteed to arrive in order. Use thin-event notifications to retrieve the latest Refund or Dispute resource, deduplicate event deliveries by event ID, and keep wallet and entitlement effects idempotent by the payment operation/resource rather than event ID alone. Do not infer state order from event timestamps.
- Refunds and disputes are distinct provider workflows. Stripe Refund states include `pending`, `requires_action`, `succeeded`, `failed`, and `canceled`; an unresolved Refund is not a completed reversal. A pending refund can fail with `charge_for_pending_refund_disputed`; route that evidence to dispute review and do not issue a second refund. A Dispute has no direct Invoice reference, so correlate through its Charge or PaymentIntent and the stored Checkout/Invoice relationship. When it matches a local Ticket 0200 operation, reconcile through that operation rather than creating a second token debit here.
- Stripe API v1 idempotency keys are finite-lived (at least 24 hours, after which they can be pruned). Local recovery must use the original operation key and parameters within that window, then retrieve/reconcile the provider resource or operation metadata before any new provider action.
- Official references: [Refunds](https://docs.stripe.com/refunds), [Refund object](https://docs.stripe.com/api/refunds/object), [Idempotent requests](https://docs.stripe.com/api/idempotent_requests), [Events](https://docs.stripe.com/events/how-events-work), [Webhooks](https://docs.stripe.com/webhooks), and [Disputes API](https://docs.stripe.com/disputes/api).
- A clean upgrade from `v2026.7.1` needs no manual pre-migration SQL; the unreleased `2026.7.2` migration contains the schema changes. An installation that already applied an intermediate draft is local development drift, not a migration baseline.
- `GET /api/store/purchases` includes subscription-mode Checkout records. Shared Store history may show generic resume/retry controls based on Checkout status, but must not show token-credit status or token-only recovery actions; membership state remains based on verified lifecycle records.
- Do not use live Stripe credentials, live provider resources, or real payment details.

## Relevant Files
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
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
- app/pages/store/offers.vue
- app/pages/store/purchases.vue
- app/pages/user/[id]/index.vue
- app/components/system/previews/UserPreview.vue
- app/components/system/TargetOptions.vue
- server/api/user/[id]/index.ts
- shared/types/payments.ts
- shared/types/requests.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/admin-payment-adjustments.browser.test.ts
- server/utils/payments/RefundManager.ts
- server/api/admin/payments/adjustments/
- app/pages/store/recovery.vue
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-10: Restored resume and retry controls for subscription Checkouts in Purchase History while retaining verified membership lifecycle state and token-only wallet-cap checks.
- 2026-12-09: Added Stripe refund/dispute guidance on latest-resource thin events, duplicate and out-of-order delivery, finite idempotency retention, and keeping correlated local refunds separate from uncorrelated reversal review.
- 2026-12-09: Completed authorized Stripe sandbox validation in the isolated Software Platform sandbox using test values and Billing test clocks. Confirmed declined initial payment, successful and failed 3DS, cancellations, and both renewal outcomes. A failed renewal did not extend the paid window or grant a stipend; retrying that same invoice later produced `membership.invoice.paid`, one stipend, and a period extension through 2027-02-09. A subsequent failed renewal was recorded as `membership.invoice.failed` with HTTP 200 webhook acknowledgment and no new stipend or period extension. The app remained active through Feb 9 because its local date was Dec 9; accelerated Stripe time did not verify the local overdue date transition, which remains covered by automated lifecycle tests.
- 2026-12-09: Kept correlated voluntary-refund outcomes exclusively in Ticket 0200, where the durable operation model and reconciliation are owned; Ticket 0198 remains scoped to uncorrelated provider-originated events. Sandbox validation is the only remaining work here.
- 2026-12-09: Added membership lifecycle test-clock instructions to Hosting, including test-mode safeguards, renewal/failure assertions, and the boundary with Ticket 0200. No Stripe calls were made; sandbox validation remains pending.
- 2026-12-09: Implemented provider-originated refund/dispute handling, out-of-order membership-invoice reconciliation, and admin review controls. Full credited-token debits are wallet-bounded and audited; pending Checkout credits are canceled on debit, while no-debit resolution leaves balances and membership eligibility unchanged. Verified with `yarn.cmd typecheck`, `yarn.cmd test --file payments.unit.test.ts` (64/64), `yarn.cmd test --file stripe.server.test.ts` (33/33), and `yarn.cmd test --file admin-payment-adjustments.browser.test.ts` (9/9). Automated isolated tests only; no Stripe provider calls were made. Correlated Ticket 0200 outcome handling and Stripe sandbox lifecycle validation remain open.
- 2026-12-09: Renamed and sharpened the ownership boundary: uncorrelated provider-originated reversals and disputes remain here; application-initiated refund/cancellation operations, correlated outcomes, and recovery belong to Ticket 0200.
- 2026-12-09: Reconciled the checklist with current implementation: read-only membership status/history and API/Hosting policy/test-mode documentation are complete; `yarn test --file stripe.server.test.ts` passed (29/29). Provider-reversal admin review and Billing test-clock sandbox validation remain; no sandbox calls were made.
- 2026-12-09: Clarified ownership with Ticket 0200: this ticket covers verified membership lifecycle and provider-originated reversals/disputes; Ticket 0200 covers voluntary refunds, member-requested cancellations, and their operation recovery.
- 2026-12-09: Replaced the temporary membership-checkout mutex with a persistent unique `checkout.reservation` index, releasing reservations on failed/expired Checkouts and verified cancellation. Fresh-schema, `v2026.7.1` upgrade, migration replay, duplicate-conflict, and reservation-reacquisition probes passed with `node scripts/surreal-explore.mjs -`; `yarn.cmd test --file stripe.server.test.ts` passed (29/29) and `yarn.cmd typecheck` passed. No Stripe calls were made.
- 2026-12-09: Simplified Purchase History membership details to the offer, status, and membership dates; invoice and stipend details remain in their canonical records but are not projected into this display. The response now needs only the membership and Checkout snapshot. `yarn.cmd test --file stripe.server.test.ts` passed (29/29) and `yarn.cmd typecheck` passed; browser validation was not run.
- 2026-12-09: Prevented duplicate membership checkouts per user and offer using an existing-schema transactional mutex. Unfinished and unlinked completed checkouts, plus pending/active/overdue memberships, block duplicates; canceled memberships allow repurchase. Verified with `yarn.cmd test --file stripe.server.test.ts` (29/29) and `yarn.cmd typecheck`; automated tests only, with no Stripe calls.
- 2026-12-09: Added authenticated membership invoice/stipend history to `/store/purchases` and an active-member badge to visible profiles, respecting profile-audience settings. History is based on stored lifecycle records; only an unexpired active membership is exposed publicly, with no payment details. `yarn.cmd test --file stripe.server.test.ts` passed (28/28) and `yarn.cmd typecheck` passed; browser validation was not run.
- 2026-12-09: Added thin-event normalization for subscription activation/cancellation-schedule changes and paid InvoicePayment events. InvoicePayment events retrieve the current Invoice; membership effects require a paid Invoice, and subscription periods use the matching line-item period rather than aggregate Invoice boundaries. Fixed optional Checkout/subscription lookups to return no match instead of throwing `queryValue` 404s. Verified with `yarn.cmd test --file payments.unit.test.ts` (62/62), `yarn.cmd test --file stripe.server.test.ts` (28/28), and `yarn.cmd typecheck`. The user subsequently confirmed the local test-mode webhook flow is working; no external Stripe calls were made by the assistant.
- 2026-12-09: Added atomic `paymentHistory` entries for checkout, invoice, and membership state transitions; rows record only prior/next state (or billing window), while provider evidence remains in `paymentEvent`. No-op replays do not add duplicate transitions. Verified with `yarn.cmd test --file stripe.server.test.ts` (28/28), `yarn.cmd typecheck`, and `yarn.cmd test --sequential` (144/144); automated isolated tests only, with no Stripe sandbox calls. Provider-reversal implementation remains paused.
- 2026-12-08: Documented the approved refund, reversal, and dispute policy in Hosting and Ticket 0165; paused implementation before schema or application changes.
- 2026-12-08: Fixed the shared purchase history's misleading `credit pending` status and hid token-only recovery actions for subscription checkouts; their return message now distinguishes verified Checkout payment from invoice-based benefits. The scheduled token-retry task only handles token products; no balance or payment records were changed. Verified with `yarn.cmd test --sequential` (144/144) and `yarn.cmd typecheck`.
- 2026-12-08: Split member/admin refund and cancellation execution into Ticket 0200, which depends on this ticket's subscription, invoice, and stipend foundation; provider-reversal handling remains here.
- 2026-12-08: Validated stored `token_stipend` details against the expected token amount, interval, and applied/skipped status before accepting an idempotent replay. Malformed applied and skipped records fail with a conflict without changing wallet balances. Verified with `yarn.cmd test --file stripe.server.test.ts` (24/24) and `yarn.cmd typecheck`.
- 2026-12-08: Moved Stripe event classification and resource normalization into `StripePaymentProvider`, kept membership lifecycle rules in `SubscriptionService`, and removed `PurchaseManager` so `ProductPurchaseWorkflow` owns token fulfillment and retries. Updated webhook and startup call sites. Verified with `yarn.cmd test --file payments.unit.test.ts` (55/55), `yarn.cmd test --file stripe.server.test.ts` (24/24), and `yarn.cmd typecheck`.
- 2026-12-08: Separated provider lifecycle interpretation and notification orchestration into `SubscriptionService`, leaving `SubscriptionManager` responsible for subscription/invoice reads and atomic persistence. Verified with `yarn.cmd test --file stripe.server.test.ts` (24/24) and `yarn.cmd typecheck`.
- 2026-12-08: Implemented verified subscription and invoice persistence, paid-only idempotent token stipends, wallet-cap skips and notifications, overdue transitions, and provider-confirmed cancellation. Verified with `yarn.cmd test --file stripe.server.test.ts` (24/24) and `yarn.cmd typecheck`. Refunds, reversals, member/admin controls, membership-specific history, Hosting guidance, and Stripe sandbox lifecycle validation remain open.
- 2026-12-08: Confirmed renewal-failure timing: keep the current subscription active through `expiresAt`; set it overdue only if no renewal succeeds by then.
- 2026-12-08: Aligned Checkout types and queries with the nested provider schema, made `updatedAt` optional, and split one-time from subscription Checkout completion. Verified with `yarn test --file payments.unit.test.ts` (49/49), `yarn test --file stripe.server.test.ts` (22/22), and `yarn typecheck`.
- 2026-12-08: Reviewed and approved the generic subscription, invoice, and benefit schema. Fresh-schema and `v2026.7.1` upgrade probes confirmed `updatedAt` remains unset on creation and is set on mutation; no manual pre-migration SQL is needed for the clean upgrade path. Payment-adjustment records remain deferred.
- 2026-12-08: Clarified that cancellation still proceeds at the end of the paid interval when a refund request in the 48-hour window is denied for insufficient wallet balance.
- 2026-12-08: Ticket created.
