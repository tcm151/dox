# Ticket 0208: Separate Payment Provider Details from Domain Contracts

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Keep application-owned payment workflows and domain contracts independent of Stripe SDK and configuration details, while retaining the provider references needed for reconciliation. Preserve Stripe as the only supported provider; this ticket does not add another integration.

## Requirements
- [x] Inventory provider-specific configuration, event/resource data, and SDK references in shared types, payment services, managers, and provider adapters; define what belongs inside the provider boundary.
- [x] Keep Stripe SDK objects, secrets, webhook verification, and Stripe configuration inside the server-side provider integration rather than shared domain contracts or managers.
- [x] Keep the payment domain contract cohesive, using optional fields and inline nested groupings where appropriate; avoid near-duplicate projections that differ by only a few fields.
- [x] Preserve the installation-level provider lock and provider-issued resource IDs and correlation data required for reconciliation; do not restore a per-record provider discriminator.
- [x] Keep payment workflows dependent on provider-neutral inputs and results, with the Stripe adapter mapping its requests, responses, and events to those contracts.
- [x] Add focused, network-independent tests for provider mapping and service behavior; keep the existing test-mode-only restriction and do not require a second provider.
- [x] Avoid persisted-schema changes in this ticket. If provider separation requires a storage change, stop and propose a separate schema-first ticket for review.

## Tasks
- [x] Trace current provider-specific references from configuration and startup through PaymentService, payment managers, shared types, and tests.
- [x] Define a clear adapter boundary and cohesive domain contract that preserve current workflow behavior and reconciliation data.
- [x] Move provider construction and Stripe configuration handling to the server integration boundary without adding an unnecessary generic provider registry.
- [x] Update focused unit tests and architecture guidance after the boundary is approved; do not perform Stripe sandbox or live-provider operations.

## Notes
- Ticket 0204 established the installation-level provider lock and the invariant that records retain provider-issued IDs without repeating the provider discriminator.
- Keep provider selection, resource IDs, and raw event envelopes distinct: the lock selects the integration, IDs support reconciliation, and raw event data may remain in the adapter-owned audit envelope.
- Ticket 0194 owns Stripe Connect and managed-hosting account routing; do not expand this ticket into Connect or multi-tenant payment support.
- Keep payment policy and orchestration in their existing domain workflows; this ticket separates contracts and integration details rather than redesigning refunds, cancellations, subscriptions, or adjustment processing.

## Relevant Files
- docs/Architecture.md
- docs/Hosting.md
- docs/tickets/completed/0204-payment-provider-identity-storage.md
- docs/tickets/completed/0207-constrain-payment-adjustment-kind-target-and-state.md
- server/plugins/01.startup.server.ts
- server/utils/SettingsManager.ts
- server/utils/payments/PaymentProviderFactory.ts
- server/utils/payments/PaymentProviderLock.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/PaymentManager.ts
- server/utils/payments/PaymentAdjustmentService.ts
- server/utils/payments/SubscriptionService.ts
- shared/types/payments.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-09: Completed the provider boundary. `yarn.cmd test --file payments.unit.test.ts` (85/85), `yarn.cmd test --file stripe.server.test.ts` (41/41), and `yarn.cmd typecheck` passed; `git diff --check` passed. No schema changes or provider operations were performed.
- 2026-12-09: Started the provider-boundary implementation. The audit found shared payment types exposing Nitro/Stripe configuration and PaymentService constructing Stripe directly; no schema changes or provider operations are in scope.
- 2026-12-09: Ticket created.
