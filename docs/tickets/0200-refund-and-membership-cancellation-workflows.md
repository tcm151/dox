# Ticket 0200: Refund and Membership Cancellation Workflows

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the durable refund-operation state and transitions needed for idempotent provider refunds and token debits.`

## Dependencies
- [0198](0198-membership-billing-refunds-lifecycle.md): Refund and cancellation effects require the verified subscription, invoice, and stipend records implemented under Ticket 0198.

## Goal
Let members and admins refund eligible one-time token purchases and paid membership invoices, and let members cancel memberships according to the approved 48-hour policy. Persist operation state so provider refunds and token debits can be safely reconciled across retries and failures.

## Requirements
- [ ] Members and admins can initiate full refunds for eligible one-time token purchases and paid membership invoices, including renewals, within 48 hours of verified payment.
- [ ] Refund eligibility and credited token amounts come from server-stored payment and benefit records; callers cannot supply the owner, amount, or entitlement being refunded.
- [ ] A voluntary refund is sent to the provider only when the owner's wallet can cover the full credited token amount. A confirmed refund removes that amount once; an insufficient balance denies the refund without a provider refund or negative wallet balance.
- [ ] A membership cancellation within 48 hours of a successful invoice immediately cancels and fully refunds when the wallet can cover the credited amount. If it cannot, deny the refund and schedule cancellation at the end of the paid interval. Cancellations after 48 hours also take effect at period end, with benefits retained until expiry.
- [ ] Failed or indeterminate provider operations remain in durable, reviewable state. Admins can resolve outstanding failures without the application reporting success or repeating provider refunds or token debits.
- [ ] Member and admin operations are authorized, auditable, and scoped to the appropriate owner and payment records; membership refunds do not add paid-content roles or other benefits.
- [ ] The workflow remains Stripe test-mode-only and uses credential-free tests; sandbox validation uses test values and Billing test clocks.

## Tasks
- [ ] Define and review durable adjustment state and its migration before implementing provider or wallet side effects.
- [ ] Add owner-scoped member routes and authorized admin routes for refunds and membership cancellation.
- [ ] Implement provider refund and cancellation operations with stable idempotency and verified outcomes.
- [ ] Coordinate refund state, token debits, cancellation transitions, and audit records through retry-safe manager workflows.
- [ ] Add member refund/cancellation controls and an admin view for unresolved operation failures with focused browser coverage.
- [ ] Update API and Hosting documentation and validate refund, cancellation, renewal, and renewal-failure scenarios in a Stripe sandbox with test values and Billing test clocks.

## Notes
- Ticket 0165 defines the approved refund, wallet, and cancellation policies. Ticket 0198 owns the verified subscription, invoice, and stipend lifecycle that this ticket depends on.
- This ticket covers voluntary refunds and member cancellation. Provider-originated reversals and disputes remain scoped to Ticket 0198.
- Durable adjustment state was deferred from Ticket 0198; this ticket scopes the minimum persistence needed to make provider and wallet effects idempotent and recoverable.
- Do not use live Stripe credentials, live provider resources, or real payment details.

## Relevant Files
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/0198-membership-billing-refunds-lifecycle.md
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
- 2026-12-08: Ticket created.
