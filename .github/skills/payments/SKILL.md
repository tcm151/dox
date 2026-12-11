---
name: payments
description: "Use when changing or reviewing ClassicForum payment flows, checkout, purchases, provider integrations, subscriptions, webhooks, reconciliation, refunds, or payment operations."
argument-hint: "Optional payment workflow or ticket"
---

# Payment Workflow And Safety

Use this workflow for payment-related code, schema, tests, UI, operations, and documentation. Payments affect money, account balances, access, and sensitive credentials; treat each change as high impact and keep the path from provider evidence to local state explicit.

## Safety Gates

- Check the current ticket, dependencies, and documented scope before changing behavior. A planned or deferred ticket is not approval to implement its workflow.
- The current Stripe integration is test-mode only and rejects live-mode keys and events. Do not weaken that boundary, connect to a live account, or move real funds. Any future live-mode work requires explicit scope, a reviewed ticket, and separate user approval.
- Do not inspect, print, copy, commit, or expose Stripe keys, webhook secrets, card data, customer payment details, or production environment files. Keep credentials server-side and follow the [Payments guide's secret-management instructions](../../../docs/Payments.md#server-secrets).
- Do not interact with Stripe Dashboard, CLI, or external provider resources unless the user authorizes that specific operation and the target sandbox is confirmed. Never submit real card details. For browser work, follow the explicit-permission and safe-interaction rules in the [browser-validation skill](../browser-validation/SKILL.md).
- Refund and reversal policies are approved in Ticket 0165. Ticket 0198 owns verified membership lifecycle and uncorrelated provider-originated reversal/dispute handling; Ticket 0200 owns application-initiated voluntary refunds and member-requested cancellations. Do not add this behavior outside the approved ticket scopes.
- If an operation or state transition is ambiguous, stop and clarify before changing money movement, wallet balances, membership status, or external provider state. Never substitute a success-shaped fallback for an unknown provider result.

## Establish The Contract

1. Read the [Payments guide](../../../docs/Payments.md), [Architecture](../../../docs/Architecture.md), the relevant sections of the [API inventory](../../../docs/API.md#payment-webhooks), the [roadmap](../../../docs/Roadmap.md), and the applicable ticket. Recheck ticket State, Dependencies, and Next; these files, not this skill, define current scope.
2. Classify the work: token purchase, referral reward, recurring membership, provider/webhook integration, managed-hosting Connect, account reconciliation, catalog configuration, or operational setup. Keep these workflows separate unless an approved ticket joins them.
3. Trace the request, provider call/event, local records, authorization checks, state transition, and side effects through the route, manager, types, schema, and tests before editing.
4. Identify the authoritative evidence for each transition and the business effect's idempotency key. Browser redirects, client-supplied prices, webhook delivery alone, and event order are not proof that a payment succeeded.
5. Keep route handlers focused on HTTP and authorization. Follow the established boundaries in [Architecture](../../../docs/Architecture.md): `PaymentService` coordinates provider workflows; `CheckoutManager` owns Checkout reads and lifecycle persistence; `PaymentEventManager` owns standalone provider-event persistence and duplicate-delivery lookup; `ProductManager` owns the versioned catalog, token Checkout preparation, wallet-capacity checks, and fulfillment; `SubscriptionManager` owns membership-offer preparation and subscription/invoice persistence; `RefundManager` owns refunds and provider-adjustment review; `CancellationManager` owns cancellations; and `StripePaymentProvider` owns Stripe requests and event verification.

## Required Invariants

- Resolve owner, product, amount, currency, quantity, interval, and fulfillment from server-owned records. Treat client input as an identifier to validate, never as the authority for a payable amount or entitlement.
- Scope every read, recovery, mutation, and fulfillment to the authenticated owner and the relevant stored payment record. Provider IDs are correlation data, not authorization.
- Verify webhook signatures against the unmodified request body before processing. Follow the current thin-event contract in [Payment Webhooks](../../../docs/API.md#payment-webhooks); retrieve and validate the current provider resource where required.
- A token checkout is fulfilled only after a signature-verified event is matched to its stored Checkout Session and the current Stripe Session confirms `status=complete` and `payment_status=paid`. A success URL, cancel URL, or browser report must never grant tokens.
- Make retries safe at every layer: provider request idempotency, event-delivery deduplication, and idempotency of the purchase/invoice business effect. Event-ID deduplication alone does not prevent duplicate fulfillment from distinct events.
- Keep financial state changes and related audit records transactional where the workflow requires it. Record enough server-owned evidence to reconcile the outcome without storing unnecessary customer or payment-method data.
- Do not conflate paid token purchases with referral rewards or recurring membership entitlements. Ticket 0165 defines membership work separately; Checkout completion alone does not grant a membership stipend.
- Respect the 65,536-token wallet ceiling. For one-time paid token purchases, Ticket 0170 requires an audited pending credit with periodic retries when the wallet is full; membership stipends that exceed the cap are skipped and warned, not queued. Do not reserve wallet capacity for an open checkout.
- Apply the schema-first review gate in the [migrations skill](../migrations/SKILL.md) for persisted-schema changes: make only schema and migration edits first, then stop for explicit review before dependent implementation.

## Implement And Validate

1. Make the smallest coherent change in the owning route/manager and preserve the established boundaries. Do not recreate the retired Developer Checkout prototype or move Checkout lifecycle persistence/provider orchestration into `ProductManager`; it owns catalog and token-purchase preparation and fulfillment.
2. Add focused tests for the actual state transition and its failure cases: invalid or missing signatures, unpaid/expired sessions, duplicate and out-of-order events, retries, ownership isolation, wallet-capacity boundaries, and idempotent fulfillment as applicable.
3. Keep automated tests credential-free and network-independent. Use mocks and the disposable test database; never make CI depend on a Stripe account or secret.
4. Run the narrowest applicable checks, then `yarn typecheck` for TypeScript/Vue changes. Useful focused commands include:
   - `yarn test --file payments.unit.test.ts`
   - `yarn test --file payment-webhook.unit.test.ts`
   - `yarn test --file stripe.server.test.ts`
   - `yarn test --sequential` for sequential Store browser tests
5. Manual provider validation must use a confirmed Stripe sandbox, test keys, test values, and an isolated local deployment. Verify the signed webhook and resulting persisted state; a hosted Checkout return is not sufficient evidence. Use Billing test clocks for subscription lifecycle scenarios. Do not claim provider delivery, reconciliation, or operational readiness from mocked tests.
6. Follow the [testing skill](../testing/SKILL.md) for test phases and when to run the full suite/build. Update API contracts when routes change, Payments/Hosting/Quickstart guidance when payment operations or deployment setup changes, and ticket progress only with verified evidence.
7. Report exact commands and results, whether validation was mocked or sandbox-based, any external operation performed with approval, and remaining lifecycle or operational checks.

## Project References

- [Architecture](../../../docs/Architecture.md)
- [Payments guide](../../../docs/Payments.md)
- [API: payment webhooks](../../../docs/API.md#payment-webhooks)
- [API: Store Purchases](../../../docs/API.md#store-purchases)
- [Stripe configuration and secrets](../../../docs/Payments.md#configure-stripe)
- [Local webhook forwarding](../../../docs/Payments.md#local-webhook-testing)
- [Roadmap](../../../docs/Roadmap.md)
- [Ticket 0170: Store Purchase and Reward Accounting](../../../docs/tickets/completed/0170-store-purchase-and-reward-accounting.md)
- [Ticket 0223: Basic Stripe Checkout Integration](../../../docs/tickets/completed/0223-basic-stripe-checkout-integration.md)
- [Ticket 0222: Embed Stripe Checkout Form in Store Purchase Flows](../../../docs/tickets/0222-embed-stripe-checkout-form-in-store.md)
- [Ticket 0165: Recurring Community Memberships](../../../docs/tickets/completed/0165-recurring-community-memberships.md)
- [Ticket 0198: Membership Lifecycle and Provider-Originated Reversals](../../../docs/tickets/completed/0198-membership-lifecycle-and-provider-originated-reversals.md)
- [Ticket 0200: Application-Initiated Refunds and Membership Cancellations](../../../docs/tickets/completed/0200-application-initiated-refunds-and-membership-cancellations.md)
- [Ticket 0194: Stripe Connect for Managed Hosting](../../../docs/tickets/backlog/0194-stripe-connect-managed-classicforum-hosting.md)
- [Ticket 0195: Synchronize Stripe Transactions and Subscriptions](../../../docs/tickets/backlog/0195-synchronize-stripe-transactions-and-subscriptions.md)
- [Ticket 0196: Configurable Token Store Catalog](../../../docs/tickets/completed/0196-configurable-token-store-catalog.md)

## Official Stripe References

Use official provider guidance alongside the repository's API contract and tickets. Recheck it when changing SDK/API versions or provider behavior.

- [Testing in a Stripe sandbox](https://docs.stripe.com/testing)
- [Secret API key best practices](https://docs.stripe.com/keys-best-practices)
- [Webhook signature verification](https://docs.stripe.com/webhooks/signature)
- [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment)
- [Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
- [Testing Billing integrations](https://docs.stripe.com/billing/testing)
- [Webhook delivery and signature troubleshooting](https://docs.stripe.com/events/manage-webhook-endpoints)
