# Ticket 0170: Store Purchase and Reward Accounting

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define purchase lifecycle states, payment verification, and accounting invariants.`

## Dependencies
- [0020](0020-store-checkout.md): Purchase routes and actions must use the feature-gated checkout foundation.

## Goal
Deliver a safe, auditable single-purchase and reward-accounting path for the store. Only verified purchase events should produce fulfillment or account credits, and retries must not duplicate them.

## Requirements
- [ ] Purchase records capture the owner, product, amount, currency, payment reference, and lifecycle state needed for reconciliation.
- [ ] Checkout is unavailable when the feature flag from Ticket 0020 is disabled, and only server-verified successful payments can fulfill a purchase.
- [ ] Purchase and reward accounting uses idempotent operations; retries and duplicate payment notifications cannot double-fulfill or double-credit.
- [ ] Failed payments, cancellations, refunds, and reversals preserve auditable account balances and do not issue incorrect rewards.
- [ ] Authorization and abuse protections prevent replay, duplicate claims, and cross-account fulfillment, reusing existing referral safeguards where applicable.
- [ ] Focused tests cover payment states, retries, duplicates, reversals, authorization, and account isolation.

## Tasks
- [ ] Define the purchase and payment lifecycle, verification source, account ownership, reward model, and refund or reversal behavior.
- [x] Confirm that self-hosted, self-managed use has no fee paid to ClassicForum; each community owns its processor account and receives payouts, while external hosting and processor costs may still apply.
- [ ] Decide whether managed/hosted service has a fee and define how it is disclosed and accounted for.
- [ ] Select the provider and document secure per-community account setup for self-hosted and managed/hosted use before integration.
- [ ] Implement purchase records and verified payment transitions behind the checkout feature flag.
- [ ] Apply rewards and token accounting exactly once, with auditable balance changes and referral-informed abuse protections.
- [ ] Add focused server coverage for successful, failed, retried, duplicate, refunded, and reversed payments.

## Notes
- This ticket covers one-time store purchases and purchase/reward accounting; recurring membership billing and entitlements are tracked separately in Ticket 0165.
- Ticket 0020 provides only the feature-gated checkout foundation; it does not implement functional purchase fulfillment or accounting.
- Reuse safeguards from completed Ticket 0019 without conflating referral rewards with store purchases.
- Each community is the merchant of record and responsible for its provider account, payouts, and processing fees. Self-hosted, self-managed use has no fee paid to ClassicForum, but external hosting and processor costs may still apply. A fee for managed/hosted service is an open option and must be recorded separately from payment and reward accounting. Provider selection remains open.

## Relevant Files
- app/pages/store.vue
- app/utils/settings.ts
- shared/types/index.ts
- server/api/profile/referral.ts
- server/assets/schema.surql
- server/assets/migrations/
- docs/tickets/0020-store-checkout.md
- docs/tickets/0165-recurring-community-memberships.md
- docs/Roadmap.md

## Progress Log
- 2026-12-04: Clarified that self-managed use has no ClassicForum fee, while external hosting/processor costs may apply; managed-service pricing remains undecided.
- 2026-12-03: Ticket created to track the purchase and accounting prerequisite identified in Phase F1.
