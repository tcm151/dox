# Ticket 0194: Stripe Connect for Managed ClassicForum Hosting

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the connected-account model and capability requirements for managed communities.`

## Dependencies
- [0170](0170-store-purchase-and-reward-accounting.md): Managed one-time payments must use the established purchase and reward-accounting lifecycle.
- [0165](0165-recurring-community-memberships.md): Managed subscriptions must use the established membership and entitlement lifecycles.

## Goal
Integrate Stripe Connect for managed ClassicForum instances so hosted communities can accept one-time and recurring payments through their own connected accounts. Each community remains the merchant of record and receives its payouts.

## Requirements
- [ ] Platform Stripe credentials remain server-side, and each managed community is securely mapped to its own connected account without cross-community access.
- [ ] Communities can complete Stripe-hosted onboarding, and managed payments remain unavailable until the connected account has the required capabilities and payout eligibility.
- [ ] One-time store payments and recurring membership subscriptions are routed as direct charges to the correct community account using server-trusted purchase or plan details.
- [ ] No application fee is charged unless a separate managed-service pricing decision explicitly authorizes and documents it.
- [ ] Signature-verified Connect and connected-account webhook events update account readiness and report payment or subscription outcomes to the relevant lifecycle; redirects alone are not authoritative.
- [ ] Duplicate or out-of-order events cannot incorrectly activate payments or memberships or cause duplicate processing.
- [ ] Focused tests cover onboarding and capability states, tenant isolation, payment routing, webhook verification, retries, and recurring lifecycle events.
- [ ] Supported merchant countries, currencies, payout requirements, and account limitations are documented before managed payments are enabled.

## Tasks
- [ ] Confirm the connected-account type, required capabilities, supported community countries, and direct-charge behavior for one-time and recurring payments.
- [ ] Implement server-side Connect configuration, Stripe-hosted onboarding, connected-account mapping, and account-readiness handling.
- [ ] Route one-time and recurring checkout through the correct connected account without accepting a client-supplied account identifier.
- [ ] Verify and process Connect account and payment lifecycle events, integrating with Tickets 0170 and 0165 without duplicating purchase accounting or entitlement rules.
- [ ] Add focused tests for account isolation, readiness gating, charge routing, and verified payment and subscription events.

## Notes
- This ticket covers the managed/hosted platform path. Self-hosted communities configure their own Stripe credentials under Ticket 0193.
- Ticket 0171 recommends Stripe-hosted Connect onboarding and direct charges so each community remains merchant of record and receives payment proceeds.
- Managed-service pricing and any application fee remain undecided; provider processing fees, refunds, disputes, and compliance responsibilities must remain explicit.

## Relevant Files
- TBD
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/0170-store-purchase-and-reward-accounting.md
- docs/tickets/completed/0193-basic-stripe-checkout-integration.md
- docs/tickets/completed/0171-research-canadian-global-payment-processors.md

## Progress Log
- 2026-12-06: Added prerequisites for the common Stripe, purchase, and membership workflows.
- 2026-12-06: Ticket created.
