# Ticket 0165: Recurring Community Memberships

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
As a long-term extension of a functional store and token economy, let community operators offer recurring paid memberships with clearly defined member benefits.

## Requirements
- [x] The billing owner, available baseline plan, monthly renewal interval, price, and current token-only member benefit are defined before implementation.
- [x] The current membership grants tokens only; a future member/supporter role for paid-content access is separate scope.
- [x] The recommended baseline community plan, stipend cadence, non-expiring token policy, and 65,536-token wallet cap are documented.
- [x] One-time checkout and store/token accounting are functional and validated before exposing the test-mode subscription checkout; membership benefits remain disabled.
- [x] A server-priced, test-mode-only subscription Checkout can be created for a confirmed user using a configured weekly, monthly, or yearly interval.
- [x] Payment refund and reversal policy is documented for one-time purchases and recurring memberships before any refund-side effects are implemented.
- [x] Ticket 0198 delivers verified membership lifecycle and uncorrelated provider-reversal handling; Ticket 0200 delivers application-initiated voluntary refunds and member-requested cancellations; Ticket 0201 gates new availability without disrupting existing memberships.
- [x] Final end-to-end Stripe sandbox acceptance covers declined and authentication-required membership payments, cancellation, renewal, and renewal failure using test values and Billing test clocks.

## Tasks
- [x] Confirm that self-hosted, self-managed use has no fee paid to ClassicForum; each community owns its processor account and receives payouts, while external hosting and processor costs may still apply.
- [x] Document secure self-hosted Stripe account setup.
- [x] Define membership lifecycle rules.
- [x] Define plan management, subscription lifecycle states, cancellation, renewal failure, and entitlement rules.
  - [x] Document the settled invoice-to-stipend payment-event contract.
  - [x] Set current benefits to the token stipend only and define the cancellation/refund timing.
  - [x] Define monthly-equivalent stipend amounts for weekly, monthly, and yearly invoices.
  - [x] Define membership status transitions and renewal-failure states before implementation.
- [x] Define payment refund and reversal policy for one-time purchases and recurring memberships, including token-credit and membership-entitlement effects, before implementation is scoped.
- [x] Define shared-wallet token limits: tokens do not expire; skip and warn on a stipend that would exceed 65,536; cap media-deletion refunds at the remaining balance capacity and warn about any unrecovered remainder.
- [x] Define integration with the store and token accounting without assuming memberships are equivalent to token purchases.
- [x] Create linked implementation tickets for verified membership lifecycle/provider reversals and voluntary refunds/member-requested cancellations.
- [x] Run final end-to-end membership sandbox acceptance after Tickets 0198, 0200, and 0201 are complete.

## Notes
- This ticket owns the approved membership policy and aggregate acceptance only. Tickets 0198 and 0200 own membership workflows; Ticket 0201 owns shared capability settings. This ticket does not duplicate their implementation tasks.
- Ticket 0219 tracks cross-workflow payment finalization; this ticket retains ownership of aggregate membership acceptance.
- This is a long-term goal, not part of the initial checkout foundation in Ticket 0020.
- Roadmap Phase F requires functional checkout and purchase/reward accounting before recurring memberships are enabled.
- Refund policy: members and admins can initiate full refunds within 48 hours after a one-time token purchase or the most recent invoice, by billing period, on an active membership, including renewals, only when the total fungible wallet balance is at least the credited token amount; the refund debits that amount. A successful membership-invoice refund immediately cancels the subscription; pending or unsuccessful refunds do not. Otherwise deny the voluntary refund. Membership cancellation is separate: it schedules the end of the paid period without issuing a refund or debiting tokens. Ticket 0200 owns these application-initiated operations; Ticket 0198 owns uncorrelated provider-originated reversals and dispute review.
- Each community is the merchant of record and responsible for its provider account and processor fees. Self-hosted, self-managed use has no fee paid to ClassicForum, but external hosting and processor costs may still apply. A separate user-count-based managed-hosting service subscription is outside this membership scope; its metric and rate remain an independent business decision. The current membership grants tokens only; a future member/supporter role may gate paid content as separate scope.
- A failed renewal does not move an active subscription to `overdue` while `expiresAt` is still in the future. If no payment succeeds by `expiresAt`, it becomes `overdue`; a scheduled cancellation remains active through the paid window with `cancelAtExpiry` set, and `canceledAt` records actual cancellation.
- The initial membership baseline is CA$5/month with a 1,024-token monthly stipend. One-time token offers use the same CA$5-for-1,024-token baseline. Tokens do not expire; the shared wallet is capped at 65,536. If a full stipend would exceed the cap, skip that grant without queuing it and warn the member.
- Checkout completion alone does not grant a stipend. A signature-verified paid invoice associated through its Stripe Subscription with the local membership grants its interval stipend once while token use is enabled, keyed to the invoice/business effect rather than only the webhook event ID: 236 tokens weekly, 1,024 monthly, or 12,288 yearly, rounded per invoice with no fractional carry. When token use is disabled, record the stipend as skipped and do not queue it. A failed invoice grants nothing; if a retry later makes that invoice paid, it may grant once only if token use is enabled when the paid invoice is processed.
- A member-requested cancellation schedules the end of the paid period, regardless of the refund window or wallet balance, and retains benefits until expiry. A separate eligible full invoice refund cancels immediately only after the refund succeeds; pending or unsuccessful refunds do not cancel the membership.
- Provider-originated reversal policy: a verified full refund of a one-time token purchase or paid membership invoice debits the full related token credit automatically only when the wallet can cover it; otherwise it enters admin review without creating a negative balance. Partial refunds and all disputes enter admin review with no automatic debit. Admin review may debit only the full related credit if the current wallet covers it or resolve with no debit; partial debits are not allowed. Reversal review does not change membership status or future stipend eligibility.
- Resolve invoice-to-subscription ownership from Stripe's related resources and the stored Subscription ID; do not use browser-return data or client-supplied identifiers to identify the member.
- Current membership benefits are limited to the token stipend. A future member/supporter role that gates paid content is separate scope and must not be conflated with token credits.
- Product billing can use weekly, monthly, or yearly intervals. The stipend is monthly-equivalent by paid invoice, rounded per invoice with no fractional carry.
- Ticket 0198 owns verified membership lifecycle and uncorrelated provider-originated reversal/dispute review; Ticket 0200 owns application-initiated refunds, member-requested cancellations, correlated provider outcomes, and recovery. Refunds remain asynchronous provider operations, so policy completion depends on verified outcomes rather than a successful request response.
- Stripe is selected for the initial checkout and recurring payment integration; managed-hosted Connect is tracked in Ticket 0194.
- Subscription checkout, verified invoice stipends, membership lifecycle, and uncorrelated adjustment review are implemented under Ticket 0198. Application-initiated refunds and cancellations, including member controls, direct member invoice refunds, admin recovery, and sandbox validation, are complete under Ticket 0200.
- Ticket 0198 scopes invoice stipends, verified membership lifecycle and read-only status, uncorrelated provider-originated reversal/dispute review, and related operational validation. Ticket 0200 scopes application-initiated voluntary refund operations and member-requested cancellation operations.

## Relevant Files
- app/pages/store.vue
- server/api/store/subscriptions/checkout.post.ts
- server/utils/payments/SubscriptionPurchaseWorkflow.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- app/utils/media.ts
- shared/utils/tokens.ts
- app/utils/settings.ts
- server/assets/migrations/2026.7.2.surql
- server/assets/schema.surql
- server/utils/media.ts
- shared/types/index.ts
- server/api/admin/settings/[id]/update.ts
- docs/Roadmap.md

## Progress Log
- 2026-12-11: Clarified that token use and membership sales are independent. Paid membership invoices received while token use is disabled record a skipped stipend without changing membership status or the paid period.
- 2026-12-11: Completed final aggregate membership acceptance after Tickets 0198, 0200, and 0201 were complete. In the confirmed isolated Stripe TEST environment, a declined initial payment left its Checkout open and resumable with no paid invoice, stipend, or membership. A resumed 3D Secure-required attempt failed authentication and also produced no paid invoice, stipend, or membership. Successful authentication, cancellation, renewal, and renewal-failure evidence remains recorded in Tickets 0198 and 0200. The open test Checkout was left untouched to expire naturally; no refund, subscription cancellation, or Billing test-clock advancement was performed.
- 2026-12-11: Ticket 0200 is complete; its refund and cancellation implementation and acceptance checks are finished. Final membership acceptance for declined and authentication-required payments and the approved lifecycle remains next.
- 2026-12-09: Aligned the payment guidance with Stripe's asynchronous Refund statuses, finite API v1 idempotency retention, unordered/duplicate webhook delivery, and the distinction between refunds and disputes; implementation ownership remains in Tickets 0198 and 0200.
- 2026-12-09: Renamed Tickets 0198 and 0200 to make the ownership boundary explicit: uncorrelated provider-originated reversals versus application-initiated refunds and member cancellations.
- 2026-12-09: Linked final membership acceptance to Ticket 0201's capability gates while keeping policy and aggregate acceptance here and detailed workflows in Tickets 0198 and 0200.
- 2026-12-09: Narrowed this ticket to approved membership policy and aggregate acceptance; linked the distinct lifecycle/reversal and voluntary refund/cancellation implementation scopes in Tickets 0198 and 0200.
- 2026-12-09: Clarified implementation ownership: Ticket 0198 handles provider-originated reversals/disputes and verified membership lifecycle; Ticket 0200 handles voluntary refunds and member-requested cancellations.
- 2026-12-08: Documented the approved full-refund, partial-refund, and dispute-review policy; provider-reversal implementation is paused in Ticket 0198.
- 2026-12-08: Split refund and cancellation implementation into Ticket 0200, with Ticket 0198 as its lifecycle prerequisite.
- 2026-12-08: Completed Ticket 0198's type-specific validation for persisted `token_stipend` details; malformed records are rejected on invoice replay without changing wallet balances.
- 2026-12-08: Confirmed renewal failures leave an active subscription through its current paid window; status becomes overdue after `expiresAt` only if no payment succeeds.
- 2026-12-08: Reviewed the generic subscription, invoice, and benefit schema under Ticket 0198; provider-event status transitions were still open at that point.
- 2026-12-08: Confirmed that a membership cancellation during the 48-hour refund window still takes effect at period end when the wallet cannot cover a full refund; deny the refund but retain benefits through the paid interval.
- 2026-12-08: Created Ticket 0198 for the approved membership stipend, refund/reversal, cancellation, admin-review, and operational-validation scope. Implementation remains pending its schema-first review; no membership or refund side effects have been implemented.
- 2026-12-08: Approved monthly-equivalent invoice stipends (236 weekly, 1,024 monthly, 12,288 yearly, rounded per invoice without fractional carry), 48-hour refunds after every paid subscription invoice and one-time purchase when the fungible wallet can cover the token debit, and admin review for provider reversals that cannot be debited without a negative balance. Refunds and membership lifecycle behavior remain unimplemented pending scoped tickets.
- 2026-12-08: Expanded catalog-configured subscription checkout cadence to weekly, monthly, and yearly without changing the monthly stipend baseline or implementing membership benefits. Verified with `yarn test --file payments.unit.test.ts` (48/48), `yarn test --file admin.browser.test.ts` (3/3), and `yarn typecheck`.
- 2026-12-07: Added a server-priced monthly subscription Checkout for confirmed users using test-mode Stripe only; verified with `yarn test --unit` (106/106), `yarn typecheck`, `yarn test --file stripe.server.test.ts` (19/19), and `yarn test --sequential` (141/141). These were automated checks; no Stripe sandbox or external provider calls were made. Invoice stipends and membership lifecycle effects remain unimplemented.
- 2026-12-07: Took ownership of the remaining Stripe sandbox lifecycle validation from Ticket 0170 and added refund/reversal policy definition to the membership scope; behavior remains unimplemented pending policy.
- 2026-12-07: Set current benefits to tokens only, cancellation at the end of the paid period, no token expiry, and a 65,536 wallet cap with skipped stipends and capped media refunds. Deferred member/supporter paid-content access to future scope.
- 2026-12-07: Raised the one-time and monthly payment baseline to CA$5 for 1,024 tokens; the prior CA$1/256-token payment baseline is superseded.
- 2026-12-07: Defined the settled invoice-paid-only stipend contract; membership access, cancellation timing, and rollover interactions remain open.
- 2026-12-07: Approved and added a one-time migration to proportionally recalculate historical media charges for the 32,768-byte rate; original upload byte sizes are unavailable, so stored amounts are scaled by 1/16 and rounded.
- 2026-12-07: Set new and existing user balances to 256 tokens and changed processed-media cost to one token per 32,768 bytes.
- 2026-12-07: Set award transfers to 64 tokens, retained the 65,536 balance ceiling, and removed the media token-cost fallback while preserving historical charges.
- 2026-12-06: Selected a CA$1 monthly membership baseline with a 256-token stipend and up to 12 months of rollover in the shared wallet.
- 2026-12-06: Reclassified Ticket 0194 as a managed-hosting extension after the core membership workflow.
- 2026-12-06: Added Ticket 0194 as a prerequisite for managed-hosted membership billing.
- 2026-12-06: Added Ticket 0193 as the recurring Stripe billing prerequisite and updated provider-selection scope.
- 2026-12-04: Clarified that self-managed use has no ClassicForum fee, while external hosting/processor costs may apply; managed-service pricing remains undecided.
- 2026-12-03: Added the functional purchase and reward accounting prerequisite in Ticket 0170; it depends on the checkout foundation in Ticket 0020.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-30: Ticket created.
