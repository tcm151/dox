# Ticket 0200: Application-Initiated Refunds and Membership Cancellations

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Let members and admins request application-initiated voluntary refunds for eligible one-time token purchases and paid membership invoices, and let members request membership cancellations according to the approved policy. This ticket owns those local operations, their outbound provider calls, correlated outcomes, and retry/recovery state. Provider-originated reversals or disputes without a matching local refund operation belong to Ticket 0198.

## Requirements
- [x] Members and admins can initiate full application-managed voluntary refunds for eligible one-time token purchases and the most recent invoice, by billing period, on an active membership within 48 hours of verified payment.
- [x] Refund eligibility and credited token amounts come from server-stored payment and benefit records; callers cannot supply the owner, amount, or entitlement being refunded.
- [x] A voluntary refund is sent to the provider only when the owner's wallet can cover the full credited token amount. A confirmed refund removes that amount once; an insufficient balance denies the refund without a provider refund or negative wallet balance.
- [x] Stripe Refund states `pending` and `requires_action` remain unresolved; only `succeeded` completes the local refund. The local operation preserves `failed` and `canceled` as distinct terminal statuses; both restore reserved tokens at most once, subject to the wallet cap.
- [x] A successful direct membership-invoice refund immediately cancels the associated active subscription and releases its checkout reservation; pending or unsuccessful refunds do not cancel it.
- [x] Verified provider outcomes correlated to a local voluntary refund operation are reconciled and applied once through that operation, including duplicate or out-of-order events for the same resource; they are not also processed as an uncorrelated provider-originated reversal or separate review case under Ticket 0198.
- [x] Replaying an event after a refund operation reaches a terminal state is an idempotent no-op; contradictory or unverifiable provider states are reconciled from the current Refund or held for review rather than silently changing wallet state.
- [x] A member-requested cancellation never initiates a refund or debits tokens. Without an already-completed invoice refund, it schedules cancellation at period end regardless of the refund window or wallet balance, retaining benefits through expiry. A completed invoice refund can be reconciled into immediate cancellation without issuing another refund.
- [x] A pending or uncertain invoice refund keeps membership active and blocks a conflicting cancellation request; a definitive refund failure or denial allows cancellation at period end.
- [x] Failed or indeterminate application-initiated provider operations remain in durable, reviewable state. Admins can resolve outstanding operation failures without the application reporting success or repeating provider refunds or token debits.
- [x] Retried provider requests reuse the same operation/action idempotency key and exact parameters within Stripe API v1's retention window. After that window, reconcile the known provider resource or operation metadata before any new provider request.
- [x] A dispute that overlaps a pending local refund is correlated through its stored Charge or PaymentIntent relationship, routed to dispute review, and handled without a second refund or duplicate token debit.
- [x] Member and admin operations are authorized, auditable, and scoped to the appropriate owner and payment records; membership refunds do not add paid-content roles or other benefits.
- [x] Each user holds one membership reservation across offers from Checkout creation through failure/expiry or confirmed cancellation; pending, active, overdue, and period-end-scheduled memberships retain the slot.
- [x] Profile membership endpoints resolve the caller's current membership and newest eligible invoice server-side without accepting target IDs; Store membership history remains available.
- [x] Membership history returns all invoices without relying on array order; `latestInvoiceId` identifies the newest invoice by billing period.
- [x] Automated payment tests use dummy test-mode credentials and do not require command-line Stripe environment variables.
- [x] Validate the workflow in a Stripe sandbox with test values and Billing test clocks.

## Tasks
- [x] Define and review durable operation state for application-initiated voluntary refunds and member-requested cancellations, including its migration, before implementing provider or wallet side effects; do not duplicate Ticket 0198's provider-event or uncorrelated reversal-review records.
- [x] Add owner-scoped member routes and authorized admin routes for refunds and membership cancellation.
- [x] Enforce one per-user membership reservation across offers and replace member-facing Store membership actions with profile-scoped current-membership routes while retaining Store history.
- [x] Return all membership invoices with UI-required fields and resolve the newest invoice ID separately from invoice-array order.
- [x] Implement provider refund and cancellation operations with stable idempotency and verified outcomes.
  - [x] Persist the provider Refund ID, exact status (including distinct `canceled`), and available failure reason; treat `pending` and `requires_action` as unresolved.
  - [x] Retry with the original key and request parameters only within the provider retention window; after it, reconcile by provider ID or local operation metadata before a new action.
  - [x] Cover a lost response after Stripe creates a Refund: retry or retrieve the same resource before rejecting on the Charge's updated `amount_refunded`, and never create a second Refund.
  - [x] Make repeated terminal webhook deliveries idempotent, including `failed` and `canceled` outcomes, and send conflicting evidence to review.
  - [x] Preserve the Charge/PaymentIntent correlation needed to recognize a dispute that overlaps an in-flight local refund.
- [x] Coordinate refund state, token debits, cancellation transitions, and audit records through retry-safe manager workflows.
- [x] Keep cancellation scheduling independent of refund eligibility and wallet balance; the cancellation route never reserves or issues a refund.
- [x] Add member refund/cancellation controls and an admin view for unresolved local-operation failures with focused browser coverage; do not add Ticket 0198's uncorrelated provider-reversal review controls here.
- [x] Update API and Hosting documentation.
- [x] Validate refund, cancellation, renewal, and renewal-failure scenarios in a Stripe sandbox with test values and Billing test clocks.
  - [x] Add and test a development-only application-clock override for time-dependent refund and membership-expiry checks; do not change the host clock.
  - [x] Verify successful renewal on the existing `tcm` membership: the Jan 10–Feb 10, 2027 invoice period was paid and its 1,024-token stipend applied once.
  - [x] Verify renewal failure on the Apr 10, 2027 invoice after the Feb and Mar invoices were paid: Stripe shows the subscription Overdue and invoice Retrying; ClassicForum records the invoice as failed, grants no stipend, and retains membership only through Apr 10.
  - [x] Verify the app-local overdue transition after the paid period expires with app time aligned to the simulation.
  - [x] Validate the one-time token-package refund from the prior sandbox run; purchase history shows it refunded, with one reservation and one completed refund in Store Payment Logs. Do not repeat it.
  - [x] Validate membership-invoice refund timing with app/provider times aligned and the temporary 10-minute window.
    - [x] Refund a fresh paid invoice within 10 minutes; Purchase History shows completed and Store Payment Logs show one reservation/completion pair.
    - [x] Verify rejection of a paid invoice older than 10 minutes on a separate saved sandbox account (admin), with explicit approval: the refund control was unavailable, the endpoint returned 409, no refund operation appeared in Store Payment Logs, and the active paid membership remained unchanged.
  - [x] Use Purchase History to cancel the already-refunded active membership; verify the existing completed refund is reused and its checkout reservation is released without another refund.
  - [x] On a fresh active membership, refund only the newest paid invoice and verify successful confirmation immediately cancels the subscription and releases its reservation.
  - [x] Validate member cancellation within 48 hours on a clean subscription; verify period-end scheduling with no refund or token debit.
  - [x] Validate member cancellation after 48 hours on a separate clean subscription; verify cancellation at period end and benefits through expiry.

## Notes
- Ticket 0219 tracks cross-workflow payment finalization; this ticket retains ownership of refund/cancellation acceptance and restoring both 48-hour windows.
- Ticket 0165 defines the approved refund, wallet, and cancellation policies. Ticket 0198 owns verified membership lifecycle and review of provider-originated reversals/disputes that are not correlated to a local refund operation. This ticket owns application-initiated voluntary refunds and member-requested cancellations.
- Ticket 0201 gates new purchase and token-use actions only. Refund and cancellation controls for existing payment records remain available when those capabilities are disabled.
- Persist and reconcile each local voluntary refund operation here, including its verified provider outcome and exactly-once token debit. Correlated outcomes must not also create a separate reversal debit or review case in Ticket 0198. Verified provider cancellation events continue to update canonical membership lifecycle under Ticket 0198.
- Durable operation state here is limited to application-initiated refund and cancellation requests, their outbound provider actions, correlated outcomes, retries, and recovery. Uncorrelated provider-originated reversals and disputes remain in Ticket 0198.
- Stripe's thin webhook events are asynchronous, may be duplicated, and are not delivered in guaranteed order. Fetch the latest related resource, deduplicate event IDs, and protect the business effect by operation/resource identity; an event ID is not a substitute for refund idempotency.
- A Stripe Refund can remain pending while Stripe lacks available balance, become `requires_action`, or later fail/cancel. A response that creates a Refund is not proof the customer received it. If Stripe reports `charge_for_pending_refund_disputed`, handle the dispute under Ticket 0198 and reconcile the local refund operation without submitting another refund.
- Stripe API v1 idempotency results can be pruned after at least 24 hours. A same-key retry is for the same request within that retention window; after it, first retrieve the known Refund or search by the operation's metadata and reconcile before creating another provider-side effect.
- Official references: [Refunds](https://docs.stripe.com/refunds), [Refund object](https://docs.stripe.com/api/refunds/object), [Idempotent requests](https://docs.stripe.com/api/idempotent_requests), [Events](https://docs.stripe.com/events/how-events-work), [Webhooks](https://docs.stripe.com/webhooks), and [Disputes API](https://docs.stripe.com/disputes/api).
- Do not use live Stripe credentials, live provider resources, or real payment details.
- Sandbox validation is restricted to the confirmed Stripe test account and isolated local deployment. Do not use another customer's test clock or select **Finish simulation**.
- The Stripe **Auto-cancels Mar 10, 2027** label is a sandbox artifact per the operator; ignore it for this validation. At Apr 17, Stripe labels the subscription Overdue and shows the Apr 10 invoice Retrying; ClassicForum shows that invoice failed and membership active through Apr 10.
- The Stripe test clock is at Apr 17, 2027, while the app's wall date remains Dec 10, 2026. The 48-hour refund control in `app/pages/store/purchases.vue` uses `Date.now()`, and Stripe test clocks do not advance app or database time. Do not alter the host clock; use a test-only app-clock override before validating time-dependent refund/cancellation behavior.
- For the next local sandbox check, refund eligibility is temporarily shortened to 10 minutes in the purchase UI and `RefundManager`; restore both checks to 48 hours afterward. Standalone membership cancellation always schedules period-end. Do not merge or deploy this temporary override.
- The operator confirms the simulation is stopped. Do not advance the existing clock further for this test.
- Direct invoice refunds are limited to the newest invoice by billing period on an active membership with no existing cancellation. A successful refund immediately cancels the subscription and releases the checkout reservation; pending or failed refunds leave the membership active. Do not clear the reservation or purge local payment records while the provider subscription is active.
- The membership Checkout reservation is global per user across offers. It remains through a scheduled period-end cancellation and is released only after Checkout failure/expiry or confirmed membership cancellation.
- A prior one-time token refund is already recorded as completed in ClassicForum; do not repeat it.

## Relevant Files
- docs/API.md
- docs/Hosting.md
- shared/types/payments.ts
- shared/types/requests.ts
- shared/utils/paymentClock.ts
- nuxt.config.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/CancellationManager.ts
- tests/unit/payments.unit.test.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/SubscriptionManager.ts
- server/plugins/01.startup.server.ts
- server/api/user/[id]/index.ts
- server/api/profile/membership.get.ts
- server/api/profile/membership/cancel.post.ts
- server/api/profile/membership/refund.post.ts
- shared/types/payments.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/store-membership-cancellation.browser.test.ts
- scripts/test-runner/server.mjs
- app/pages/store/purchases.vue
- app/utils/refunds.ts
- app/components/lists/MembershipHistory.vue
- app/pages/store/recovery.vue
- tests/parallel/admin-payment-recovery.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-12: Definitive Stripe cancellation rejections now remain in `review` and appear in admin payment recovery; the recovery query safely handles cancellations without an associated invoice refund. Added a server regression test confirming the active membership is unchanged and no provider retry occurs. `yarn.cmd test --file stripe.server.test.ts` passed 53/53, `yarn.cmd typecheck`, `yarn.cmd test --sequential` passed 162/162, `yarn.cmd test` passed 652/652, `yarn.cmd build`, and `git diff --check` passed. No Stripe resources were accessed.
- 2026-12-11: Verified the already-refunded membership had exactly one completed refund, a completed cancellation, and a subsequent successful membership checkout confirming reservation release. No refund or cancellation was repeated. All requirements and tasks are complete; the temporary refund windows and app clock were restored.
- 2026-12-11: Verified post-48-hour cancellation on a separate clean Stripe TEST membership. With `NUXT_PUBLIC_PAYMENT_TEST_CLOCK=2027-01-10T00:00:00.000Z`, Purchase History showed period-end cancellation scheduled, membership active through Jan 11, and invoice paid; the token balance was unchanged. Removed the override and restarted the app. Restored both UI and server refund windows to 48 hours; `yarn.cmd test --file payments.unit.test.ts` passed 109/109, `yarn.cmd test --file stripe.server.test.ts` passed 51/51, `yarn.cmd typecheck`, and `git diff --check` passed. No refund or Stripe test-clock advancement occurred.
- 2026-12-11: Created one Basic monthly membership through the isolated local app using the confirmed Stripe TEST account; Purchase History showed a paid invoice through Jan 11, 2027, an active membership, and no scheduled cancellation. With `NUXT_PUBLIC_PAYMENT_TEST_CLOCK=2027-01-13T12:00:00.000Z`, the startup Expire Subscriptions task changed the local membership to overdue while the invoice remained paid and cancellation stayed unscheduled. Removed the override and restarted the app. No refund, cancellation, or Stripe test-clock advancement occurred.
- 2026-12-11: Continued authorized sandbox validation on the saved `developer` account. After refunding and canceling its prior membership, a new Basic monthly checkout succeeded, confirming the reservation was released; the paid invoice was verified and Store Refresh showed the stipend (256 to 1,280 tokens). Purchase History cancellation scheduled the new membership for Jan 11, 2027, with the invoice still paid and no refund; Store Refresh confirmed the balance remained 1,280. Separately, with explicit approval, tested the older admin invoice rejection: the refund control was unavailable, `POST /api/profile/membership/refund` returned 409, no new refund operation appeared in Store Payment Logs, and the active paid membership was unchanged. No admin refund was issued. App-local overdue and post-48-hour cancellation scenarios remain.
- 2026-12-10: Added a development-only `NUXT_PUBLIC_PAYMENT_TEST_CLOCK` override for UI and server refund eligibility plus membership-expiry decisions; audit timestamps and production behavior remain unchanged. Documented local `.env` setup. `yarn.cmd vitest run tests/unit/payments.unit.test.ts -t "Payment test clock"` (3/3), `yarn.cmd typecheck`, and focused `git diff --check` passed. `yarn.cmd test --file payments.unit.test.ts` still reports the existing `ProductManager` deferred-credit query assertion. No Stripe resources were accessed; sandbox validation remains pending.
- 2026-12-10: Removed the invoice-history cap and array-order dependency. Membership endpoints now return all invoices with UI-required fields and a separately resolved `latestInvoiceId`; refund eligibility uses that ID. Updated the API contract and reversed the browser fixture order to verify the UI does not assume the newest invoice is first. `yarn.cmd test --file stripe.server.test.ts` (50/50), `yarn.cmd test --file store-membership-cancellation.browser.test.ts` (1 passed; 9/9 runner results), `yarn.cmd typecheck`, and `git diff --check` passed. `yarn.cmd test --sequential` passed 34/37; remaining failures were the Store settings-update timeouts in tests 32 and 35 and the existing refund-label assertion in test 33. No Stripe resources were accessed.
- 2026-12-10: Added a global per-user membership reservation across offers and profile-scoped current-membership GET/cancel/refund routes; the Store history endpoint remains unchanged. Fresh-schema, v2026.7.1 upgrade, and migration-replay probes passed. `yarn.cmd test --file stripe.server.test.ts` (50/50), `yarn.cmd test --file store-membership-cancellation.browser.test.ts` (9/9 results), and `yarn.cmd typecheck` passed. `yarn.cmd test --sequential` passed 34/37 with the known Store settings-update timeouts in tests 32 and 35 and existing refund-label assertion in test 33; `yarn.cmd test --file payments.unit.test.ts` remains blocked by an unrelated `ProductManager` query assertion. No Stripe resources were accessed; sandbox acceptance remains pending.
- 2026-12-10: Moved `MembershipHistoryItem` into `shared/types/payments.ts` and replaced the custom invoice-history/refund-status projections with full invoice, benefit, and adjustment relationships. The Store derives stipend, refund, and cancellation display state from those records. `yarn.cmd typecheck`, `yarn.cmd test --file stripe.server.test.ts` (47/47), and `git diff --check` passed. `yarn.cmd test --sequential` passed 34/37; the remaining failures were the known Store settings-update timeouts in tests 32 and 35 and the existing checkout refund-label assertion in test 33. No Stripe resources were accessed.
- 2026-12-10: Reused the computed invoice and subscription backlinks for remaining benefit and adjustment lookups. Fixed cancellation recovery to read the full linked cancellation operation, so a failed invoice refund can move an immediate cancellation to period end; added a regression test. `yarn.cmd test --file stripe.server.test.ts` (47/47), `yarn.cmd typecheck`, and the focused `git diff --check` passed. No Stripe resources were accessed.
- 2026-12-10: Direct member/admin invoice refunds now cancel the active membership only after confirmed success; refunds are limited to the newest invoice on an active, uncanceled membership. `yarn.cmd test --file stripe.server.test.ts` (46/46), `yarn.cmd typecheck`, and `git diff --check` passed. `yarn.cmd test --sequential` (34/37) passed the direct membership refund-and-cancel flow but had settings-update timeouts in Store tests 32 and 35, plus a stale one-time refund status-label assertion in test 33. Updated seeded-product fixtures to `membership-basic-monthly` (Basic/basic). Sandbox validation remains pending; no Stripe calls were made.
- 2026-12-10: The operator reports a membership-invoice refund completed through ClassicForum within 10 minutes. Purchase History shows the invoice refund completed, and Store Payment Logs show one reservation/completion pair. A subsequent same-user, same-offer checkout returned 409 because the membership remains active and its reservation is intentionally held; use a separate test user for the 10-minute expiry check.
- 2026-12-10: Temporarily shortened the purchase UI and server refund-eligibility windows to 10 minutes for the next local sandbox test; the ticket's 48-hour refund policy and cancellation eligibility remain unchanged. Restore the code values to 48 hours after validation.
- 2026-12-10: Operator clarified the Stripe sandbox Auto-cancels label is not a blocker and the test clock is stopped. Confirmed renewal failure on the Apr 10 invoice: Stripe subscription is Overdue with the invoice Retrying; ClassicForum records the failed invoice, no stipend, and no extension beyond Apr 10. The app-local overdue transition remains unverified because app time is Dec 10 while the Stripe clock is Apr 17.
- 2026-12-10: Renewal-failure sandbox check: after the Feb and Mar invoices were paid, Stripe's test clock reached Apr 17. Stripe labels the subscription Overdue and the Apr 10 $5 invoice Retrying. ClassicForum Payment Logs show `membership.invoice.failed`; Purchase History shows the Apr 10–May 10 invoice failed, no stipend, and membership active through Apr 10. The app-local overdue state and final retry outcome remain unverified because app time is Dec 10 and the clock is still advancing. No further advance is planned.
- 2026-12-10: Confirmed the one-time token refund was already performed in the prior sandbox run. ClassicForum purchase history shows it refunded, and Store Payment Logs show one reservation and one completed refund. Documented that time-dependent refund/cancellation checks need a test-only app-clock override; do not change the host clock.
- 2026-12-10: Resumed authorized sandbox acceptance. Verified the successful renewal on the existing `tcm` membership in the confirmed test account: Stripe's Jan 10 invoice was paid; ClassicForum records the Jan 10–Feb 10 period, the 1,024-token stipend, and a 10,496-token balance. Added the ordered validation plan; renewal failure is next. The operator reports the clock Ready, but the shared Dashboard snapshot still showed advancing.
- 2026-12-10: Reopened for backend validation and fixed the concurrent wallet-depletion race: cancellation now falls back to period end only when no refund operation was created; unresolved refund operations remain in review. The test runner now supplies dummy Stripe test-mode environment values. `yarn.cmd test --file stripe.server.test.ts` (43/43), `yarn.cmd test --file payments.unit.test.ts` (95/95), and `yarn.cmd typecheck` passed without CLI Stripe environment overrides. Sandbox acceptance remains paused; no provider operations were performed.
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
