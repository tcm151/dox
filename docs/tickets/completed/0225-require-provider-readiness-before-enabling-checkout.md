# Ticket 0225: Require Provider Readiness Before Enabling Checkout

## Status
- State: `Completed`
- Priority: `High`
- Next: `None`

## Goal
Prevent administrators from enabling Checkout and prevent new payment sessions from being created until the server has the required test-mode Stripe configuration. Preserve existing payment management and keep live-mode payments out of scope.

## Requirements
- [x] Checkout cannot be enabled unless the test-mode Stripe secret, webhook signing secret, public base URL, provider selection, and payment currency are locally configured and valid.
- [x] Token, membership, and retry Checkout session creation fails closed if provider configuration is incomplete, including when saved settings remain enabled after an environment change.
- [x] Configuration failures return an actionable service-unavailable error without exposing secret values or preventing unrelated existing-payment management.
- [x] Readiness validation makes no external Stripe request and does not claim to verify credential validity or webhook delivery.
- [x] Automated tests remain credential-free and confirm that incomplete configuration cannot create a Stripe Checkout Session.

## Tasks
- [x] Add a test-mode Stripe Checkout readiness check for credentials, webhook signing secret, public base URL, and currency.
- [x] Enforce readiness before saving enabled Checkout settings and before creating token, membership, or retry Checkout sessions.
- [x] Add focused tests for valid and incomplete configuration and preserve existing provider-management behavior.
- [x] Update the Payments guide, API inventory, and environment example to explain the required configuration and validation limits.

## Notes
- Ticket 0223's initial allowance for Checkout without a webhook secret is superseded for enabling Checkout and creating new sessions.
- The provider remains test-mode-only. Static checks do not prove that a Stripe credential or currency is accepted or that the configured signing secret matches the endpoint; verify a signed sandbox event before enabling public Checkout.
- Related work: Ticket 0201, Ticket 0219, and Ticket 0223.

## Relevant Files
- docs/.env.example
- docs/API.md
- docs/Payments.md
- server/api/admin/settings/[id]/update.ts
- server/api/store/checkout.ts
- server/api/store/purchases/retry.post.ts
- server/api/store/subscriptions/checkout.post.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/unit/payments.unit.test.ts

## Progress Log
- 2026-12-12: Completed the Checkout readiness gate. `yarn.cmd typecheck`, `yarn.cmd test --file payments.unit.test.ts` (120/120), `yarn.cmd test --file store-currency.unit.test.ts` (4/4), `yarn.cmd test --file stripe.server.test.ts` (53/53), and `git diff --check` passed. Validation was local and credential-free; no Stripe request or payment operation was performed.
- 2026-12-12: Ticket created.
