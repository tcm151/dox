# Ticket 0194: Stripe Connect for Managed ClassicForum Hosting

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the connected-account model and capability requirements for managed communities.`

## Dependencies
- [0198](0198-membership-lifecycle-and-provider-originated-reversals.md): Connected-account membership charges must enter the verified membership lifecycle; uncorrelated provider reversals use its review workflow.
- [0200](0200-application-initiated-refunds-and-membership-cancellations.md): Connected-account application-initiated refunds and member cancellation requests must use its idempotent operation workflows.
- [0201](0201-configurable-payment-features-and-token-economy.md): Managed checkout routes must obey the shared capability gates before new payment actions are enabled.

## Goal
Integrate Stripe Connect so members of managed ClassicForum communities can pay each community through its connected account. Limit this ticket to account onboarding, readiness, isolation, and routing verified provider context through existing purchase, membership, refund, and cancellation workflows; it does not own their accounting or business rules.

## Requirements
- [ ] Platform Stripe credentials remain server-side, and each managed community is securely mapped to its own connected account without cross-community access.
- [ ] Communities can complete Stripe-hosted onboarding, and managed payments remain unavailable until the connected account has the required capabilities and payout eligibility.
- [ ] One-time store payments and recurring membership subscriptions are routed as direct charges to the correct community account using server-trusted purchase or plan details.
- [ ] Managed checkout and subscription initiation honor Ticket 0201's capability settings; connected-account readiness cannot bypass a disabled feature.
- [ ] No application fee is charged unless a separate managed-service pricing decision explicitly authorizes and documents it.
- [ ] Signature-verified Connect and connected-account webhook events update account readiness and route provider context to the owning lifecycle workflow; this ticket does not apply purchase, membership, refund, or cancellation effects, and redirects alone are not authoritative.
- [ ] Duplicate or out-of-order events cannot incorrectly activate payments or memberships or cause duplicate processing.
- [ ] Focused tests cover onboarding and capability states, tenant isolation, payment routing, webhook verification, retries, and recurring lifecycle events.
- [ ] Supported merchant countries, currencies, payout requirements, and account limitations are documented before managed payments are enabled.

## Tasks
- [ ] Confirm the connected-account type, required capabilities, supported community countries, and direct-charge behavior for one-time and recurring payments.
- [ ] Implement server-side Connect configuration, Stripe-hosted onboarding, connected-account mapping, and account-readiness handling.
- [ ] Route one-time and recurring checkout through the correct connected account without accepting a client-supplied account identifier, while honoring Ticket 0201's capability gates.
- [ ] Route verified connected-account events to the existing workflows in Tickets 0170, 0198, and 0200 without duplicating purchase accounting, membership entitlements, or refund/cancellation rules.
- [ ] Add focused tests for account isolation, readiness gating, charge routing, and verified payment and subscription events.

## Notes
- This ticket covers the managed/hosted platform path. Self-hosted communities configure their own Stripe credentials under Ticket 0193.
- Ticket 0171 recommends Stripe-hosted Connect onboarding and direct charges so each community remains merchant of record and receives payment proceeds.
- Ticket 0201 owns user-facing payment capability settings; this ticket applies those gates to managed checkout without implementing or duplicating them.
- The ClassicForum managed-hosting service subscription is separate from community payments and is outside this Connect integration; its user-count metric and rate remain an independent business decision. This does not authorize an application fee on community payments. Provider processing fees, refunds, disputes, and compliance responsibilities must remain explicit.

## Relevant Files
- TBD
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/completed/0170-store-purchase-and-reward-accounting.md
- docs/tickets/completed/0193-basic-stripe-checkout-integration.md
- docs/tickets/completed/0171-research-canadian-global-payment-processors.md
- docs/tickets/0198-membership-lifecycle-and-provider-originated-reversals.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- docs/tickets/0201-configurable-payment-features-and-token-economy.md

## Progress Log
- 2026-12-09: Linked managed checkout availability to Ticket 0201's shared capability gates.
- 2026-12-09: Narrowed Connect scope to connected-account setup, readiness, isolation, and provider-context routing; existing purchase, membership, refund, and cancellation effects remain with their workflow tickets.
- 2026-12-06: Added prerequisites for the common Stripe, purchase, and membership workflows.
- 2026-12-06: Ticket created.
