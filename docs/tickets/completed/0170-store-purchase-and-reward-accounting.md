# Ticket 0170: Store Purchase and Reward Accounting

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Deliver a safe, auditable single-purchase and reward-accounting path for the store. Only verified purchase events should produce fulfillment or account credits, and retries must not duplicate them.

## Requirements
- [x] Purchase records capture the owner, product, amount, currency, payment reference, and lifecycle state needed for reconciliation.
- [x] Checkout is unavailable when the feature flag from Ticket 0020 is disabled, and only a signature-verified Checkout Session that Stripe confirms as paid can fulfill a purchase.
- [x] One-time payments grant 1,024 tokens for a baseline CA$5 offer, with package prices and token amounts resolved from server-owned definitions; the shared balance never exceeds 65,536 tokens.
- [x] Do not begin a payable checkout unless the full token package fits under the balance cap at request time; do not reserve capacity, and defer plus retry verified credits if intervening activity fills the wallet.
- [x] The Store supports an account-scoped cart for multiple token packages and quantities; failed checkout attempts retain the cart, and it clears only after a valid hosted Checkout response.
- [x] Purchase and reward accounting uses idempotent operations; retries and duplicate payment notifications cannot double-fulfill or double-credit.
- [x] Failed or cancelled payments do not credit tokens. Refund and reversal effects were outside this ticket's original scope and are handled by Tickets 0198 and 0200.
- [x] Authorization and abuse protections prevent replay, duplicate claims, and cross-account fulfillment, reusing existing referral safeguards where applicable.
- [x] Store pages are available only to authenticated accounts with the `confirmed` trait; signed-out visitors go to the feed and unconfirmed visitors go to confirmation settings.
- [x] Focused tests cover payment states, retries, duplicates, authorization, and account isolation.

## Tasks
- [x] Define the purchase and payment lifecycle, verification source, account ownership, reward model, and deferred refund scope.
- [x] Confirm that self-hosted, self-managed use has no fee paid to ClassicForum; each community owns its processor account and receives payouts, while external hosting and processor costs may still apply.
- [x] Decide whether managed/hosted service has a fee and define how it is disclosed and accounted for.
- [x] Document secure per-community Stripe account setup for self-hosted use.
- [x] Implement purchase records and verified payment transitions behind the checkout feature flag.
- [x] Enforce the Ticket 0020 feature flag in every public purchase route; keep developer-only sandbox routes exempt.
- [x] Enforce the 65,536-token balance ceiling at checkout and fulfillment; audit and retry paid credits that cannot currently fit.
- [x] Add an account-scoped cart with quantity controls, multi-package checkout, and recovery-safe clearing behavior.
- [x] Apply rewards and token accounting exactly once, with auditable balance changes and referral-informed abuse protections.
- [x] Add focused server coverage for successful, failed, retried, and duplicate payments.
- [x] Restrict Store pages to authenticated, confirmed accounts and verify direct-route access.

## Notes
- This ticket covers one-time store purchases and purchase/reward accounting. Ticket 0165 records membership policy and aggregate acceptance; Ticket 0198 owns recurring billing, invoice benefits, and provider-originated reversals, while Ticket 0200 owns voluntary refunds and member-requested cancellations.
- Ticket 0020 provides only the feature-gated checkout foundation; it does not implement functional purchase fulfillment or accounting.
- The initial Stripe integration is tracked in Ticket 0223; this ticket remains responsible for purchase lifecycle, fulfillment, and reward accounting.
- Membership lifecycle and provider-reversal sandbox validation is tracked in Ticket 0198; voluntary refund and cancellation validation is tracked in Ticket 0200. Ticket 0165 owns final aggregate membership acceptance; CI remains credential-free and mock-based.
- Enforce the existing 65,536-token wallet ceiling for store credits. Check current capacity before checkout, but do not reserve it for open checkouts. If intervening activity fills the wallet before verified fulfillment, keep the paid credit pending, write an audit entry, and retry periodically without exceeding the cap.
- One-time token offers use a CA$5-for-1,024-token baseline. Multipliers 1/2/5/10 map to CA$5/10/25/50 and 1,024/2,048/5,120/10,240 tokens. Resolve the product and token amount server-side; never trust a client-supplied amount.
- A purchase remains pending until a signature-verified `v1.checkout.session.completed` event is tied to its stored Checkout Session and Stripe confirms `status=complete` and `payment_status=paid`. Browser return or cancel URLs and webhook receipt without paid status are not authoritative.
- A verified `v1.checkout.session.expired` event closes the attempt without fulfillment. Declined attempts do not earn tokens and remain retryable while the Checkout Session is open; only a successfully paid purchase transitions to paid.
- Resolve the signed event through the stored provider Checkout Session ID and take the owner, offer, amount, and currency from server-owned records. Deduplicate provider events by event ID and make fulfillment/token credit idempotent by purchase identity so distinct events cannot double-credit.
- Referral claims grant the referrer 64 tokens; keep this reward separate from paid store purchase accounting.
- Refund and reversal effects were outside this ticket's original implementation. Ticket 0165 defines the approved policies; Ticket 0198 owns provider-originated reversal/dispute handling, while Ticket 0200 owns voluntary refunds and member-requested membership cancellations. Those later workflows can adjust credited token balances under their respective rules.
- Reuse safeguards from completed Ticket 0019 without conflating referral rewards with store purchases.
- Each community is the merchant of record and responsible for its provider account, payouts, and processing fees. Self-hosted, self-managed use has no fee paid to ClassicForum, but external hosting and processor costs may still apply.
- Managed-hosting service pricing is a separate business decision and is not implemented by this purchase workflow. Ticket 0194 covers Connect for managed communities, not service-subscription pricing; do not treat any future hosting fee as a community purchase or reward.
- Managed-hosted Connect is a follow-on integration in Ticket 0194 after the core purchase lifecycle.

## Relevant Files
- app/pages/store.vue
- app/components/system/Navbar.client.vue
- app/pages/store/cart.vue
- app/pages/store/offers.vue
- app/pages/store/purchases.vue
- app/pages/store/referrals.vue
- app/utils/settings.ts
- docs/API.md
- shared/types/index.ts
- shared/types/payments.ts
- app/utils/cart.ts
- nuxt.config.ts
- docs/Architecture.md
- server/api/profile/referral.ts
- server/api/store/checkout.ts
- server/api/store/products.ts
- server/api/store/purchases.ts
- server/api/store/purchases/resume.post.ts
- server/api/store/purchases/retry.post.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentEventManager.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/ProductManager.ts
- server/utils/repos/ReferralManager.ts
- shared/utils/tokens.ts
- server/assets/schema.surql
- server/assets/migrations/
- docs/Roadmap.md
- tests/parallel/stripe.server.test.ts
- tests/sequential/32-store-cart.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/unit/payments.unit.test.ts

## Progress Log
- 2026-12-10: Corrected the deferred-token audit lookup's parenthesized SurrealQL subquery and validated token-only checkout recovery before service construction. `yarn.cmd test --file payments.unit.test.ts` passed 94/94, `yarn.cmd test --file stripe.server.test.ts` passed 42/42 after earlier runner-cache/cleanup failures, and `yarn.cmd typecheck` passed; no Stripe provider operations were performed.
- 2026-12-09: Aligned membership references with the policy/acceptance scope in Ticket 0165 and workflow ownership in Tickets 0198 and 0200.
- 2026-12-09: Clarified follow-up ticket ownership: provider-originated reversals/disputes belong to Ticket 0198, while voluntary refunds belong to Ticket 0200.
- 2026-12-07: Completed the one-time store purchase and reward-accounting scope; moved remaining Stripe sandbox lifecycle validation and refund-policy definition to Ticket 0165.
- 2026-12-07: Merged referral actions into Store Offers, removed the Referrals tab, and retained `/store/referrals` as a redirect for existing links. Verified with `yarn typecheck` and `yarn test --sequential` (141/141).
- 2026-12-07: Removed redundant authentication and confirmation checks/messages from Store child pages; route-level access control remains in place. Verified with `yarn typecheck` and `yarn test --sequential` (141/141).
- 2026-12-07: Restricted Store pages to authenticated, confirmed accounts, hid the Store navbar link for other sessions, and disabled SSR for Store routes. Verified with `yarn typecheck` and `yarn test --sequential` (141/141).
- 2026-12-07: Added account-scoped multi-package cart checkout; verified with `yarn typecheck`, focused payment tests, sequential tests (139/139), the full suite (474/474), and a successful production build.
- 2026-12-07: Moved checkout resume/retry into Store purchase history and retired the fixed-price Developer Checkout prototype; token products now exercise Stripe Checkout in test mode.
- 2026-12-07: Documented secure self-hosted Stripe setup and added server coverage verifying purchase history is scoped to its owner.
- 2026-12-07: Defined managed-hosted pricing as a separate, user-count-based subscription intended to cover hosting costs, separate from community purchase and reward accounting.
- 2026-12-07: Added server coverage for deferred token credits, scheduled retries, and duplicate fulfillment; verified the balance and audit records remain correct.
- 2026-12-07: Defined each token package as a persisted, versioned Product with server-owned name, price, currency, and token fulfillment; checkout now references the selected product.
- 2026-12-07: Established a server-owned token catalog in ProductManager and exposed its offers through a public API consumed by the store page; PurchaseManager owns checkout, fulfillment, and deferred retries.
- 2026-12-07: Verified wallet-capacity deferral, deferred audit, scheduled selection, and exactly-once credit after capacity returns with disposable SurrealDB probes; corrected the audit lookup.
- 2026-12-07: Split the store into Offers, Purchase History, and Referrals tabs; Stripe product-checkout returns now open purchase history.
- 2026-12-07: Replaced pending-purchase reservation with audited, deferred token credits and scheduled retries; public store purchase routes and fulfillment implementation are in progress.
- 2026-12-07: Took ownership of the remaining Stripe sandbox lifecycle checks moved from completed Ticket 0223.
- 2026-12-07: Set the shared 65,536-token ceiling for store rewards; token packages that cannot fit must be blocked before payment.
- 2026-12-07: Assigned server-side public-route flag enforcement to this ticket; Ticket 0020 now covers only the completed flag foundation.
- 2026-12-07: Revised one-time token offers to the CA$5/1,024-token baseline and scaled the existing package multipliers.
- 2026-12-07: Defined the one-time purchase verification, paid/expired state, and exactly-once reward contract; refund and reversal processing remain deferred.
- 2026-12-06: Reclassified Ticket 0194 as a managed-hosting extension after the core purchase workflow.
- 2026-12-06: Added Ticket 0194 as a prerequisite for managed-hosted purchase processing.
- 2026-12-06: Selected Stripe for the initial integration; tracked the integration separately in Ticket 0223.
- 2026-12-04: Clarified that self-managed use has no ClassicForum fee, while external hosting/processor costs may apply; managed-service pricing remains undecided.
- 2026-12-03: Ticket created to track the purchase and accounting prerequisite identified in Phase F1.
