# Ticket 0165: Recurring Community Memberships

## Status
- State: Planned
- Priority: Low
- Next: Define secure self-hosted account setup and plan-management rules for the token-only membership.

## Dependencies
- [0170](0170-store-purchase-and-reward-accounting.md): Recurring memberships require functional, verified, and idempotent purchase and reward accounting.

## Goal
As a long-term extension of a functional store and token economy, let community operators offer recurring paid memberships with clearly defined member benefits.

## Requirements
- [x] The billing owner, available baseline plan, monthly renewal interval, price, and current token-only member benefit are defined before implementation.
- [x] The current membership grants tokens only; a future member/supporter role for paid-content access is separate scope.
- [ ] The baseline community membership costs CA$5/month and grants 1,024 tokens per verified monthly payment; tokens do not expire and the shared wallet remains capped at 65,536.
- [ ] Each verified monthly invoice that is paid grants 1,024 tokens once; if the full grant would exceed the wallet cap, skip it without queuing and warn the member. Checkout completion and failed invoices grant nothing, cancellation takes effect at the end of the paid period, and previously credited tokens are never revoked in this phase.
- [ ] Payment events are idempotent, and retries cannot duplicate charges, token grants, or membership benefits.
- [ ] Members can review their status and cancel according to the documented billing terms.
- [ ] Recurring memberships are not enabled until checkout and store/token accounting are functional and validated.

## Tasks
- [x] Confirm that self-hosted, self-managed use has no fee paid to ClassicForum; each community owns its processor account and receives payouts, while external hosting and processor costs may still apply.
- [ ] Decide whether managed/hosted service has a fee, and define its pricing separately from community payment processing.
- [ ] Define secure self-hosted Stripe account setup and membership lifecycle rules.
- [ ] Define plan management, subscription lifecycle states, cancellation, renewal failure, and entitlement rules; defer payment refunds and reversals to a future scope.
  - [x] Document the settled invoice-to-stipend payment-event contract.
  - [x] Set current benefits to the token stipend only and cancellation to the end of the paid period, with no separate grace period.
- [x] Define shared-wallet token limits: tokens do not expire; skip and warn on a stipend that would exceed 65,536; cap media-deletion refunds at the remaining balance capacity and warn about any unrecovered remainder.
- [ ] Define integration with the store and token accounting without assuming memberships are equivalent to token purchases.
- [ ] Create scoped implementation tickets for billing, entitlement enforcement, administration, member controls, and operational documentation.
- [ ] Add focused coverage for payment event retries, lifecycle transitions, entitlement changes, and account isolation.

## Notes
- This is a long-term goal, not part of the initial checkout foundation in Ticket 0020.
- Roadmap Phase E must deliver functional checkout and purchase/reward accounting before recurring memberships are enabled.
- Each community is the merchant of record and responsible for its provider account and processor fees. Self-hosted, self-managed use has no fee paid to ClassicForum, but external hosting and processor costs may still apply. Managed/hosted service pricing remains separate from community membership pricing. The current membership grants tokens only; a future member/supporter role may gate paid content as separate scope.
- The initial membership baseline is CA$5/month with a 1,024-token monthly stipend. One-time token offers use the same CA$5-for-1,024-token baseline. Tokens do not expire; the shared wallet is capped at 65,536. If a full monthly stipend would exceed the cap, skip that grant without queuing it and warn the member.
- Checkout completion alone does not grant a stipend. A signature-verified paid invoice associated through its Stripe Subscription with the local membership grants 1,024 tokens once, keyed to the invoice/business effect rather than only the webhook event ID. A failed invoice grants nothing; if a retry later makes that invoice paid, it may grant once. Cancellation takes effect at the end of the paid period and stops future invoice grants without revoking prior token credits.
- Resolve invoice-to-subscription ownership from Stripe's related resources and the stored Subscription ID; do not use browser-return data or client-supplied identifiers to identify the member. Media-deletion refunds are capped at available wallet capacity, with a warning if any remainder cannot be restored.
- Current membership benefits are limited to the token stipend. A future member/supporter role that gates paid content is separate scope and must not be conflated with token credits.
- New accounts start with 256 tokens, and processed media is charged at `Math.round(processedBytes / 32_768)`. A 0.5-MiB processed image costs 16 tokens, so the stipend covers 64 such images per month (about 14.8 per week).
- User and content awards transfer 64 tokens. The user balance ceiling remains 65,536 tokens.
- New media records must store the computed token charge explicitly. The 2026.7.2 migration proportionally rescales historical media token amounts by 1/16 (2,048 to 32,768 bytes per token), rounded to an integer because original byte sizes are unavailable; deletion refunds use the recalculated amount and cannot raise the shared wallet above 65,536. The migration resets existing user balances to 256 and recalculates media tokens once; replay must not repeat either operation. Payment refunds and reversals are deferred, and credited tokens are not revoked in this phase.
- Stripe is selected for the initial checkout and recurring payment integration; managed-hosted Connect is tracked in Ticket 0194.

## Relevant Files
- app/pages/store.vue
- app/utils/media.ts
- shared/utils/tokenEconomy.ts
- app/utils/settings.ts
- server/assets/migrations/2026.7.2.surql
- server/assets/schema.surql
- server/utils/media.ts
- shared/types/index.ts
- server/api/admin/settings/[id]/update.ts
- docs/Roadmap.md

## Progress Log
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
