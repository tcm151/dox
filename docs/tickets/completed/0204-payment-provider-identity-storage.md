# Ticket 0204: Payment Provider Identity Storage

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Use runtime configuration as the installation's single payment-provider selector instead of repeating its discriminator on payment records. Prevent existing payment records from being silently routed through a different provider, while retaining provider-issued resource IDs for reconciliation and provider operations.

## Requirements
- [x] `NUXT_PAYMENTS_PROVIDER` selects the provider for an installation; startup records it in internal `appSettings.payments.provider` and rejects later mismatches.
- [x] Remove only the repeated provider discriminator from Checkout, payment event, and payment adjustment records, along with redundant query filters and provider-scoped index components.
- [x] Preserve provider-issued Checkout Session, subscription, invoice, and adjustment resource IDs and all correlation data needed to retrieve, reconcile, or act on provider resources.
- [x] The migration from `v2026.7.1` creates the final payment schema directly; no payment-record backfill is required.
- [x] Add focused tests for provider selection and for correctly scoped checkout, event, invoice, refund, cancellation, and adjustment workflows under the chosen model.
- [x] Update hosting and architecture guidance to explain provider selection, the internal lock, and the lack of a supported provider-switch path.

## Tasks
- [x] Trace provider configuration and every persisted discriminator through schema, migrations, types, query callers, and tests; distinguish these from provider-issued resource IDs.
- [x] Design the installation-level provider lock and validate the schema/migration baseline.
- [x] Prepare and validate only the schema and migration changes that remove per-record discriminators, then stop for review before dependent implementation.
- [x] After schema/migration approval, update types, payment workflows, provider-scoped indexes and queries, tests, and hosting/architecture guidance.

## Notes
- `NUXT_PAYMENTS_PROVIDER` currently selects the configured provider, and Stripe is the only supported provider. Do not treat the current single-provider implementation as proof that stored identity can be removed without checking provider-change behavior.
- Direction confirmed: do not repeat the provider discriminator on individual payment records. Store the selected provider at `appSettings.payments.provider`, keep it out of settings APIs, and reject a different runtime configuration on startup.
- The previous release `v2026.7.1` predates the payment schema, so the active unreleased migration creates the final schema directly. Existing local payment data has been wiped; no payment-record backfill or reset guard is needed.
- `checkout.provider.id` participates in Checkout uniqueness and reservation indexes. `paymentEvent.provider` scopes event deduplication, and `paymentAdjustment.provider` scopes operation records; update all three together.
- Do not confuse provider discriminators with provider-issued resource IDs. Checkout session/subscription IDs, invoice IDs, and adjustment resource IDs are still needed to retrieve, reconcile, or act on provider resources.
- Keep any future connected-account or community/tenant routing separate from the installation's payment-provider identity; Ticket 0194 covers that managed-hosting concern.
- Related work: Ticket 0193, Ticket 0194, Ticket 0200, and Ticket 0203.

## Relevant Files
- docs/Architecture.md
- docs/Hosting.md
- docs/tickets/completed/0193-basic-stripe-checkout-integration.md
- docs/tickets/0194-stripe-connect-managed-classicforum-hosting.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- docs/tickets/0203-protect-payment-capabilities-with-outstanding-obligations.md
- server/assets/schema.surql
- server/assets/migrations/2026.7.2.surql
- shared/types/payments.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/PaymentManager.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/CancellationManager.ts
- server/utils/payments/SubscriptionManager.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- tests/parallel/stripe.server.test.ts
- server/utils/payments/PaymentProviderLock.ts
- server/utils/SettingsManager.ts
- server/plugins/01.startup.server.ts

## Progress Log
- 2026-12-09: Runtime lock, payment consumers, tests, and hosting/architecture guidance completed. Sequential suite, typecheck, and production build passed; full test run is blocked by two pre-existing payment retry-count expectations.
- 2026-12-09: Schema and migration approved; implementation started with the internal provider lock and discriminator-free data model.
- 2026-12-09: Schema/migration validated against fresh installs and the `v2026.7.1` baseline; no legacy payment schema exists in that release.
- 2026-12-09: Direction confirmed to remove repeated provider discriminators from payment records while retaining provider-issued resource IDs; provider-change protection and schema/migration review remain pending.
- 2026-12-09: Clarified manager simplification opportunities and separated provider discriminators from provider-issued resource IDs.
- 2026-12-09: Ticket created.
