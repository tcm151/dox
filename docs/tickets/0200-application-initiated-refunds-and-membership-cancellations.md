# Ticket 0200: Application-Initiated Refunds and Membership Cancellations

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define durable operation state and transitions for application-initiated refunds and membership cancellation requests.`

## Dependencies
- [0198](0198-membership-lifecycle-and-provider-originated-reversals.md): Membership refund and cancellation requests rely on the verified subscription, invoice, and stipend records implemented under Ticket 0198.
- [0201](0201-configurable-payment-features-and-token-economy.md): Refund and cancellation controls must follow the capability-disable contract and remain available for existing payment records.

## Goal
Let members and admins request application-initiated voluntary refunds for eligible one-time token purchases and paid membership invoices, and let members request membership cancellations according to the approved policy. This ticket owns those local operations, their outbound provider calls, correlated outcomes, and retry/recovery state. Provider-originated reversals or disputes without a matching local refund operation belong to Ticket 0198.

## Requirements
- [ ] Members and admins can initiate full application-managed voluntary refunds for eligible one-time token purchases and paid membership invoices, including renewals, within 48 hours of verified payment.
- [ ] Refund eligibility and credited token amounts come from server-stored payment and benefit records; callers cannot supply the owner, amount, or entitlement being refunded.
- [ ] A voluntary refund is sent to the provider only when the owner's wallet can cover the full credited token amount. A confirmed refund removes that amount once; an insufficient balance denies the refund without a provider refund or negative wallet balance.
- [ ] Verified provider outcomes correlated to a local voluntary refund operation are reconciled and applied once through that operation; they are not also processed as an uncorrelated provider-originated reversal or separate review case under Ticket 0198.
- [ ] A membership cancellation within 48 hours of a successful invoice immediately cancels and fully refunds when the wallet can cover the credited amount. If it cannot, deny the refund and schedule cancellation at the end of the paid interval. Cancellations after 48 hours also take effect at period end, with benefits retained until expiry.
- [ ] Failed or indeterminate application-initiated provider operations remain in durable, reviewable state. Admins can resolve outstanding operation failures without the application reporting success or repeating provider refunds or token debits.
- [ ] Member and admin operations are authorized, auditable, and scoped to the appropriate owner and payment records; membership refunds do not add paid-content roles or other benefits.
- [ ] The workflow remains Stripe test-mode-only and uses credential-free tests; sandbox validation uses test values and Billing test clocks.

## Tasks
- [ ] Define and review durable operation state for application-initiated voluntary refunds and member-requested cancellations, including its migration, before implementing provider or wallet side effects; do not duplicate Ticket 0198's provider-event or uncorrelated reversal-review records.
- [ ] Add owner-scoped member routes and authorized admin routes for refunds and membership cancellation.
- [ ] Implement provider refund and cancellation operations with stable idempotency and verified outcomes.
- [ ] Coordinate refund state, token debits, cancellation transitions, and audit records through retry-safe manager workflows.
- [ ] Add member refund/cancellation controls and an admin view for unresolved local-operation failures with focused browser coverage; do not add Ticket 0198's uncorrelated provider-reversal review controls here.
- [ ] Update API and Hosting documentation and validate refund, cancellation, renewal, and renewal-failure scenarios in a Stripe sandbox with test values and Billing test clocks.

## Notes
- Ticket 0165 defines the approved refund, wallet, and cancellation policies. Ticket 0198 owns verified membership lifecycle and review of provider-originated reversals/disputes that are not correlated to a local refund operation. This ticket owns application-initiated voluntary refunds and member-requested cancellations.
- Ticket 0201 gates new purchase and token-use actions only. Refund and cancellation controls for existing payment records remain available when those capabilities are disabled.
- Persist and reconcile each local voluntary refund operation here, including its verified provider outcome and exactly-once token debit. Correlated outcomes must not also create a separate reversal debit or review case in Ticket 0198. Verified provider cancellation events continue to update canonical membership lifecycle under Ticket 0198.
- Durable operation state here is limited to application-initiated refund and cancellation requests, their outbound provider actions, correlated outcomes, retries, and recovery. Uncorrelated provider-originated reversals and disputes remain in Ticket 0198.
- Do not use live Stripe credentials, live provider resources, or real payment details.

## Relevant Files
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/0198-membership-lifecycle-and-provider-originated-reversals.md
- docs/API.md
- docs/Hosting.md
- shared/types/payments.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/PaymentManager.ts
- server/utils/payments/SubscriptionManager.ts
- server/utils/payments/SubscriptionService.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/25-store.browser.test.ts

## Progress Log
- 2026-12-09: Renamed and clarified this ticket as the owner of application-initiated voluntary refund and member-requested cancellation operations, including their correlated provider outcomes and recovery; uncorrelated provider-originated reversals and disputes remain in Ticket 0198.
- 2026-12-09: Added Ticket 0201 as the capability-gating prerequisite so existing payment refund/cancellation controls remain distinct from disabling new sales.
- 2026-12-09: Clarified the boundary with Ticket 0198: this ticket owns voluntary refunds and member-requested cancellations, including operation recovery; provider-originated reversals/disputes and canonical membership lifecycle remain in Ticket 0198.
- 2026-12-08: Ticket created.
