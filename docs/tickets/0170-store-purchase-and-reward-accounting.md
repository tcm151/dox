# Ticket 0170: Store Purchase and Reward Accounting

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Implement feature-gated purchase records and verified paid transitions on top of the completed Ticket 0020 and Ticket 0193 foundations.`

## Goal
Deliver a safe, auditable single-purchase and reward-accounting path for the store. Only verified purchase events should produce fulfillment or account credits, and retries must not duplicate them.

## Requirements
- [ ] Purchase records capture the owner, product, amount, currency, payment reference, and lifecycle state needed for reconciliation.
- [ ] Checkout is unavailable when the feature flag from Ticket 0020 is disabled, and only a signature-verified Checkout Session that Stripe confirms as paid can fulfill a purchase.
- [ ] One-time payments grant 1,024 tokens for a baseline CA$5 offer, with package prices and token amounts resolved from server-owned definitions; the shared balance never exceeds 65,536 tokens.
- [ ] Do not begin a payable checkout unless the full token package fits under the balance cap and capacity is protected from competing pending purchases; disable/reject offers that cannot be fulfilled.
- [ ] Purchase and reward accounting uses idempotent operations; retries and duplicate payment notifications cannot double-fulfill or double-credit.
- [ ] Failed or cancelled payments do not credit tokens. Refund and reversal processing is deferred; tokens credited in this phase are never revoked.
- [ ] Authorization and abuse protections prevent replay, duplicate claims, and cross-account fulfillment, reusing existing referral safeguards where applicable.
- [ ] Focused tests cover payment states, retries, duplicates, authorization, and account isolation.

## Tasks
- [x] Define the purchase and payment lifecycle, verification source, account ownership, reward model, and deferred refund scope.
- [x] Confirm that self-hosted, self-managed use has no fee paid to ClassicForum; each community owns its processor account and receives payouts, while external hosting and processor costs may still apply.
- [ ] Decide whether managed/hosted service has a fee and define how it is disclosed and accounted for.
- [ ] Document secure per-community Stripe account setup for self-hosted use.
- [ ] Implement purchase records and verified payment transitions behind the checkout feature flag.
- [ ] Enforce the Ticket 0020 feature flag in every public purchase route; keep developer-only sandbox routes exempt.
- [ ] Enforce the 65,536-token balance ceiling and protect token capacity across pending store checkouts.
- [ ] Apply rewards and token accounting exactly once, with auditable balance changes and referral-informed abuse protections.
- [ ] Add focused server coverage for successful, failed, retried, and duplicate payments.
- [ ] Complete the remaining Stripe sandbox checks from Ticket 0193: declined and authenticated payments, cancellation, renewal, and renewal failure using test values and Billing test clocks.

## Notes
- This ticket covers one-time store purchases and purchase/reward accounting; recurring membership billing and entitlements are tracked separately in Ticket 0165.
- Ticket 0020 provides only the feature-gated checkout foundation; it does not implement functional purchase fulfillment or accounting.
- The initial Stripe integration is tracked in Ticket 0193; this ticket remains responsible for purchase lifecycle, fulfillment, and reward accounting.
- The remaining manual Stripe sandbox lifecycle checks from Ticket 0193 are tracked here; CI remains credential-free and mock-based.
- Enforce the existing 65,536-token wallet ceiling for store credits. Warn the user and block checkout before payment if a complete package cannot fit; account for pending purchases so a successful payment cannot become unfulfillable.
- One-time token offers use a CA$5-for-1,024-token baseline. Multipliers 1/2/5/10 map to CA$5/10/25/50 and 1,024/2,048/5,120/10,240 tokens. Resolve the product and token amount server-side; never trust a client-supplied amount.
- A purchase remains pending until a signature-verified `v1.checkout.session.completed` event is tied to its stored Checkout Session and Stripe confirms `status=complete` and `payment_status=paid`. Browser return or cancel URLs and webhook receipt without paid status are not authoritative.
- A verified `v1.checkout.session.expired` event closes the attempt without fulfillment. Declined attempts do not earn tokens and remain retryable while the Checkout Session is open; only a successfully paid purchase transitions to paid.
- Resolve the signed event through the stored provider Checkout Session ID and take the owner, offer, amount, and currency from server-owned records. Deduplicate provider events by event ID and make fulfillment/token credit idempotent by purchase identity so distinct events cannot double-credit.
- Referral claims grant the referrer 64 tokens; keep this reward separate from paid store purchase accounting.
- Payment refunds and reversals are not supported in this phase. Once a payment credits tokens, this phase never revokes them; add refund accounting in a future scope.
- Reuse safeguards from completed Ticket 0019 without conflating referral rewards with store purchases.
- Each community is the merchant of record and responsible for its provider account, payouts, and processing fees. Self-hosted, self-managed use has no fee paid to ClassicForum, but external hosting and processor costs may still apply. A fee for managed/hosted service is an open option and must be recorded separately from payment and reward accounting. Managed-hosted Connect is a follow-on integration in Ticket 0194 after the core purchase lifecycle; managed-service pricing remains open.

## Relevant Files
- app/pages/store.vue
- app/utils/settings.ts
- shared/types/index.ts
- server/api/profile/referral.ts
- server/utils/repos/ReferralManager.ts
- shared/utils/tokenEconomy.ts
- server/assets/schema.surql
- server/assets/migrations/
- docs/tickets/completed/0020-store-checkout.md
- docs/tickets/0165-recurring-community-memberships.md
- docs/Roadmap.md

## Progress Log
- 2026-12-07: Took ownership of the remaining Stripe sandbox lifecycle checks moved from completed Ticket 0193.
- 2026-12-07: Set the shared 65,536-token ceiling for store rewards; token packages that cannot fit must be blocked before payment.
- 2026-12-07: Assigned server-side public-route flag enforcement to this ticket; Ticket 0020 now covers only the completed flag foundation.
- 2026-12-07: Revised one-time token offers to the CA$5/1,024-token baseline and scaled the existing package multipliers.
- 2026-12-07: Defined the one-time purchase verification, paid/expired state, and exactly-once reward contract; refund and reversal processing remain deferred.
- 2026-12-06: Reclassified Ticket 0194 as a managed-hosting extension after the core purchase workflow.
- 2026-12-06: Added Ticket 0194 as a prerequisite for managed-hosted purchase processing.
- 2026-12-06: Selected Stripe for the initial integration; tracked the integration separately in Ticket 0193.
- 2026-12-04: Clarified that self-managed use has no ClassicForum fee, while external hosting/processor costs may apply; managed-service pricing remains undecided.
- 2026-12-03: Ticket created to track the purchase and accounting prerequisite identified in Phase F1.
