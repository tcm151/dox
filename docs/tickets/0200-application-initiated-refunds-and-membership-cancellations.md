# Ticket 0200: Application-Initiated Refunds and Membership Cancellations

## Status
- State: `Paused`
- Priority: `Medium`
- Next: `Resume test-mode sandbox acceptance when explicitly authorized; use test values and Billing test clocks.`

## Goal
Let members and admins request application-initiated voluntary refunds for eligible one-time token purchases and paid membership invoices, and let members request membership cancellations according to the approved policy. This ticket owns those local operations, their outbound provider calls, correlated outcomes, and retry/recovery state. Provider-originated reversals or disputes without a matching local refund operation belong to Ticket 0198.

## Requirements
- [x] Members and admins can initiate full application-managed voluntary refunds for eligible one-time token purchases and paid membership invoices, including renewals, within 48 hours of verified payment.
- [x] Refund eligibility and credited token amounts come from server-stored payment and benefit records; callers cannot supply the owner, amount, or entitlement being refunded.
- [x] A voluntary refund is sent to the provider only when the owner's wallet can cover the full credited token amount. A confirmed refund removes that amount once; an insufficient balance denies the refund without a provider refund or negative wallet balance.
- [x] Stripe Refund states `pending` and `requires_action` remain unresolved; only `succeeded` completes the local refund. The local operation preserves `failed` and `canceled` as distinct terminal statuses; both restore reserved tokens at most once, subject to the wallet cap.
- [x] Verified provider outcomes correlated to a local voluntary refund operation are reconciled and applied once through that operation, including duplicate or out-of-order events for the same resource; they are not also processed as an uncorrelated provider-originated reversal or separate review case under Ticket 0198.
- [x] Replaying an event after a refund operation reaches a terminal state is an idempotent no-op; contradictory or unverifiable provider states are reconciled from the current Refund or held for review rather than silently changing wallet state.
- [x] A membership cancellation within 48 hours of a successful invoice immediately cancels only after a full refund succeeds and the wallet can cover the credited amount. If the wallet cannot cover it, deny the refund and schedule cancellation at the end of the paid interval. If the refund is pending or requires action, keep cancellation unresolved and membership active; after a definitive refund failure, schedule cancellation at period end. Cancellations after 48 hours also take effect at period end, with benefits retained until expiry.
- [x] Failed or indeterminate application-initiated provider operations remain in durable, reviewable state. Admins can resolve outstanding operation failures without the application reporting success or repeating provider refunds or token debits.
- [x] Retried provider requests reuse the same operation/action idempotency key and exact parameters within Stripe API v1's retention window. After that window, reconcile the known provider resource or operation metadata before any new provider request.
- [x] A dispute that overlaps a pending local refund is correlated through its stored Charge or PaymentIntent relationship, routed to dispute review, and handled without a second refund or duplicate token debit.
- [x] Member and admin operations are authorized, auditable, and scoped to the appropriate owner and payment records; membership refunds do not add paid-content roles or other benefits.
- [ ] The workflow remains Stripe test-mode-only and uses credential-free tests; sandbox validation uses test values and Billing test clocks.

## Tasks
- [x] Define and review durable operation state for application-initiated voluntary refunds and member-requested cancellations, including its migration, before implementing provider or wallet side effects; do not duplicate Ticket 0198's provider-event or uncorrelated reversal-review records.
- [x] Add owner-scoped member routes and authorized admin routes for refunds and membership cancellation.
- [x] Implement provider refund and cancellation operations with stable idempotency and verified outcomes.
  - [x] Persist the provider Refund ID, exact status (including distinct `canceled`), and available failure reason; treat `pending` and `requires_action` as unresolved.
  - [x] Retry with the original key and request parameters only within the provider retention window; after it, reconcile by provider ID or local operation metadata before a new action.
  - [x] Cover a lost response after Stripe creates a Refund: retry or retrieve the same resource before rejecting on the Charge's updated `amount_refunded`, and never create a second Refund.
  - [x] Make repeated terminal webhook deliveries idempotent, including `failed` and `canceled` outcomes, and send conflicting evidence to review.
  - [x] Preserve the Charge/PaymentIntent correlation needed to recognize a dispute that overlaps an in-flight local refund.
- [x] Coordinate refund state, token debits, cancellation transitions, and audit records through retry-safe manager workflows.
- [x] Add member refund/cancellation controls and an admin view for unresolved local-operation failures with focused browser coverage; do not add Ticket 0198's uncorrelated provider-reversal review controls here.
- [x] Update API and Hosting documentation.
- [ ] Validate refund, cancellation, renewal, and renewal-failure scenarios in a Stripe sandbox with test values and Billing test clocks.

## Notes
- Ticket 0165 defines the approved refund, wallet, and cancellation policies. Ticket 0198 owns verified membership lifecycle and review of provider-originated reversals/disputes that are not correlated to a local refund operation. This ticket owns application-initiated voluntary refunds and member-requested cancellations.
- Ticket 0201 gates new purchase and token-use actions only. Refund and cancellation controls for existing payment records remain available when those capabilities are disabled.
- Persist and reconcile each local voluntary refund operation here, including its verified provider outcome and exactly-once token debit. Correlated outcomes must not also create a separate reversal debit or review case in Ticket 0198. Verified provider cancellation events continue to update canonical membership lifecycle under Ticket 0198.
- Durable operation state here is limited to application-initiated refund and cancellation requests, their outbound provider actions, correlated outcomes, retries, and recovery. Uncorrelated provider-originated reversals and disputes remain in Ticket 0198.
- Stripe's thin webhook events are asynchronous, may be duplicated, and are not delivered in guaranteed order. Fetch the latest related resource, deduplicate event IDs, and protect the business effect by operation/resource identity; an event ID is not a substitute for refund idempotency.
- A Stripe Refund can remain pending while Stripe lacks available balance, become `requires_action`, or later fail/cancel. A response that creates a Refund is not proof the customer received it. If Stripe reports `charge_for_pending_refund_disputed`, handle the dispute under Ticket 0198 and reconcile the local refund operation without submitting another refund.
- Stripe API v1 idempotency results can be pruned after at least 24 hours. A same-key retry is for the same request within that retention window; after it, first retrieve the known Refund or search by the operation's metadata and reconcile before creating another provider-side effect.
- Official references: [Refunds](https://docs.stripe.com/refunds), [Refund object](https://docs.stripe.com/api/refunds/object), [Idempotent requests](https://docs.stripe.com/api/idempotent_requests), [Events](https://docs.stripe.com/events/how-events-work), [Webhooks](https://docs.stripe.com/webhooks), and [Disputes API](https://docs.stripe.com/disputes/api).
- Do not use live Stripe credentials, live provider resources, or real payment details.

## Relevant Files
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/0198-membership-lifecycle-and-provider-originated-reversals.md
- docs/API.md
- docs/Hosting.md
- shared/types/payments.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/RefundManager.ts
- tests/unit/payments.unit.test.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/SubscriptionManager.ts
- tests/parallel/stripe.server.test.ts
- app/pages/store/purchases.vue
- app/pages/store/recovery.vue
- tests/parallel/admin-payment-recovery.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-10: Consolidated adjustment review with local-operation recovery on the Store Payment Review page and aligned purchase-history statuses. `yarn typecheck` and `yarn test --sequential` (156/156) passed; sandbox acceptance remains paused and no Stripe calls were made.
- 2026-12-09: Ticket 0208's provider-boundary backend work is complete; sandbox acceptance remains paused pending explicit authorization. No Stripe resources were accessed.
- 2026-12-09: Paused sandbox acceptance until the remaining payment backend work is settled. API and Hosting documentation are complete; no Stripe sandbox or other provider calls were made.
- 2026-12-09: Local payment validation now passes: `yarn.cmd test --file payments.unit.test.ts` (84/84), `yarn.cmd test --file stripe.server.test.ts` (41/41), and `yarn.cmd typecheck`. Fixed the correlated-dispute lookup result handling and payment-recovery ordering exposed during validation. No Stripe sandbox calls were made; sandbox validation remains the next step.
- 2026-12-09: Preserved Stripe `canceled` as a distinct local refund status, including webhook normalization, terminal replay/conflict handling, token restoration, and membership cancellation fallback. Fresh-schema, previous-release migration, and migration-replay probes passed; `yarn typecheck` passed. The new canceled-status tests passed; the focused payment unit and Stripe server files still report the known checkout retry-count and concurrent duplicate-checkout failures. No Stripe sandbox calls were made.
- 2026-12-09: On a correlated dispute, read-only reconcile any unresolved local Refund before routing the dispute to Ticket 0198 review; retain Stripe `failure_reason` in refund audit history. Added focused provider and server coverage. `yarn typecheck` and touched-file `git diff --check` passed. `yarn test --file payments.unit.test.ts` still fails the two known checkout retry-count assertions (expected 4 database calls, got 3); `yarn test --file stripe.server.test.ts` still fails the known duplicate-checkout transaction-conflict assertion (500 instead of 409). No Stripe sandbox calls were made.
- 2026-12-09: Added pre-retry Refund lookup, post-retention read-only reconciliation, and idempotent terminal-event conflict handling; both new server cases passed and `yarn typecheck` passed. The focused server run had one unrelated concurrent-checkout transaction conflict (27/28 passed); the unit run still has the two known checkout retry-count failures.
- 2026-12-09: Added member Checkout and invoice refund controls, invoice/membership history, membership cancellation controls, and admin-only local-operation recovery. `yarn typecheck`, `yarn test --sequential` (156/156), and `yarn test --file admin-payment-recovery.browser.test.ts` (2/2) passed. `yarn test --file stripe.server.test.ts` still reports the known duplicate-checkout transaction conflict (500 instead of 409). API and Hosting docs were updated; no Stripe sandbox calls were made.
- 2026-12-09: Added Stripe-documented refund state, idempotency retention, webhook delivery, lost-response reconciliation, and dispute-overlap requirements to the implementation scope; no provider operations were performed.
- 2026-12-09: Reviewed the implemented server-side refund/cancellation workflows and added focused service coverage; member-facing controls, direct member invoice refunds, admin recovery, and sandbox validation remain.
- 2026-12-09: Renamed and clarified this ticket as the owner of application-initiated voluntary refund and member-requested cancellation operations, including their correlated provider outcomes and recovery; uncorrelated provider-originated reversals and disputes remain in Ticket 0198.
- 2026-12-09: Added Ticket 0201 as the capability-gating prerequisite so existing payment refund/cancellation controls remain distinct from disabling new sales.
- 2026-12-09: Clarified the boundary with Ticket 0198: this ticket owns voluntary refunds and member-requested cancellations, including operation recovery; provider-originated reversals/disputes and canonical membership lifecycle remain in Ticket 0198.
- 2026-12-08: Ticket created.
