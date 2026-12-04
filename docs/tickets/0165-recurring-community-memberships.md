# Ticket 0165: Recurring Community Memberships

## Status
- State: Planned
- Priority: Low
- Next: Define membership benefits and their relationship to the store and token economy.

## Dependencies
- [0170](0170-store-purchase-and-reward-accounting.md): Recurring memberships require functional, verified, and idempotent purchase and reward accounting.

## Goal
As a long-term extension of a functional store and token economy, let community operators offer recurring paid memberships with clearly defined member benefits.

## Requirements
- [ ] The billing owner, available plans, renewal intervals, price, and member benefits are defined before implementation.
- [ ] The design explicitly states whether a membership grants tokens, content access, or other benefits; these must not be conflated.
- [ ] Only verified payment state grants or renews entitlements, and cancellations, failed renewals, refunds, and expiration update them consistently.
- [ ] Payment events are idempotent, and retries cannot duplicate charges, token grants, or membership benefits.
- [ ] Members can review their status and cancel according to the documented billing terms.
- [ ] Recurring memberships are not enabled until checkout and store/token accounting are functional and validated.

## Tasks
- [x] Confirm that self-hosted, self-managed use has no fee paid to ClassicForum; each community owns its processor account and receives payouts, while external hosting and processor costs may still apply.
- [ ] Decide whether managed/hosted service has a fee, and define its pricing separately from community payment processing.
- [ ] Select the provider and define secure per-community account setup for self-hosted and managed/hosted instances.
- [ ] Define plan management, subscription lifecycle states, cancellation, renewal failure, refund, and entitlement rules.
- [ ] Define integration with the store and token accounting without assuming memberships are equivalent to token purchases.
- [ ] Create scoped implementation tickets for billing, entitlement enforcement, administration, member controls, and operational documentation.
- [ ] Add focused coverage for payment event retries, lifecycle transitions, entitlement changes, and account isolation.

## Notes
- This is a long-term goal, not part of the initial checkout foundation in Ticket 0020.
- Roadmap Phase E must deliver functional checkout and purchase/reward accounting before recurring memberships are enabled.
- Each community is the merchant of record and responsible for its provider account and processor fees. Self-hosted, self-managed use has no fee paid to ClassicForum, but external hosting and processor costs may still apply. Managed/hosted setup may be monetized through a service fee or payment-platform fee; the model and pricing remain open. Provider selection and whether benefits include paid content access also remain open.

## Relevant Files
- app/pages/store.vue
- app/utils/settings.ts
- shared/types/index.ts
- server/api/admin/settings/[id]/update.ts
- docs/Roadmap.md

## Progress Log
- 2026-12-04: Clarified that self-managed use has no ClassicForum fee, while external hosting/processor costs may apply; managed-service pricing remains undecided.
- 2026-12-03: Added the functional purchase and reward accounting prerequisite in Ticket 0170; it depends on the checkout foundation in Ticket 0020.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-30: Ticket created.
