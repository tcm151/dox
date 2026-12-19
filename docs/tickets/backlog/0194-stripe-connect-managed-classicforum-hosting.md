# Ticket 0194: Stripe Connect for Managed ClassicForum Hosting

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: When managed hosting is scheduled, confirm the selected onboarding and account configuration in a Stripe sandbox.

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
- [ ] The first pilot onboards new Canadian connected accounts only, with CAD pricing and card payments. Existing-account linking and live payments are out of scope.

## Tasks
- [ ] Verify the selected connected-account configuration, hosted onboarding, readiness signals, and direct charges for one-time and recurring payments in a sandbox.
- [ ] Implement server-side Connect configuration, Stripe-hosted onboarding, connected-account mapping, and account-readiness handling.
- [ ] Route one-time and recurring checkout through the correct connected account without accepting a client-supplied account identifier, while honoring Ticket 0201's capability gates.
- [ ] Route verified connected-account events to the existing workflows in Tickets 0170, 0198, and 0200 without duplicating purchase accounting, membership entitlements, or refund/cancellation rules.
- [ ] Add focused tests for account isolation, readiness gating, charge routing, and verified payment and subscription events.

## Notes
- This ticket covers the managed/hosted platform path. Self-hosted communities configure their own Stripe credentials under Ticket 0223.
- Ticket 0171 recommends Stripe-hosted Connect onboarding and direct charges so each community remains merchant of record and receives payment proceeds.
- Ticket 0201 owns user-facing payment capability settings; this ticket applies those gates to managed checkout without implementing or duplicating them.
- The ClassicForum managed-hosting service subscription is separate from community payments and is outside this Connect integration; its user-count metric and rate remain an independent business decision. This does not authorize an application fee on community payments. Provider processing fees, refunds, disputes, and compliance responsibilities must remain explicit.

## Design Decisions
- Sandbox pilot: Canadian community merchants, CAD pricing, card payments only. Use Stripe-hosted onboarding for a new community-owned connected account with the full Stripe Dashboard. The community is the merchant of record and receives payouts. Require a configuration where Stripe bills processing fees to the connected account and takes liability for its negative balance. Verify Stripe supports that combination for the pilot and confirm the applicable terms before implementation. See [Stripe's Connect recommendations](https://docs.stripe.com/connect/integration-recommendations).
- Keep platform credentials and the instance-to-account mapping in the managed control plane. The mapping is unique in both directions within an environment. Only authorized instance admins can start onboarding. A return URL never enables sales: require current provider-confirmed card capability, charge and payout eligibility, no blocking requirements, and the applicable Ticket 0201 gates.
- Use direct charges for store purchases and memberships, with no application fees. Take the connected account from the trusted instance identity, never the browser. Pin the account to the local Checkout and subscription so lookups, retries, refunds, and cancellations stay in their original account. Disable new sales when readiness is lost; keep processing existing payments while access remains. If access is revoked, leave unresolved work pending for reconciliation.
- Verify signatures on the raw webhook body before routing. Use the verified account context and mode to resolve the instance, then fetch and correlate the current provider resource in that account. Deduplicate by environment, account, and event ID without replacing purchase/invoice idempotency. In two sandbox instances, test denied cross-account access, onboarding returns that do not enable sales, and duplicate or reordered events that do not double-fulfill.
- Defer existing-account linking, live payments, managed-service billing, and changes to self-hosted payments.

## Relevant Files
- TBD

## Progress Log
- 2026-12-18: Scoped the sandbox pilot to new Canadian connected accounts, CAD, and cards. No live enablement or application fees.
- 2026-12-11: User classified this as a post-release follow-up for the initial self-hosted release because it covers managed-hosting Connect; self-hosted communities configure their own Stripe credentials under Ticket 0223.
- 2026-12-09: Linked managed checkout availability to Ticket 0201's shared capability gates.
- 2026-12-09: Narrowed Connect scope to connected-account setup, readiness, isolation, and provider-context routing; existing purchase, membership, refund, and cancellation effects remain with their workflow tickets.
- 2026-12-06: Added prerequisites for the common Stripe, purchase, and membership workflows.
- 2026-12-06: Ticket created.
