# Ticket 0223: Basic Stripe Checkout Integration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Integrate Stripe as the initial provider for one-time store checkout and recurring memberships. Keep Checkout creation and event verification server-side, and provide trusted provider results to the owning purchase and membership workflows without taking over their accounting or entitlement rules.

## Requirements
- [x] For self-hosted deployments, each community installation uses its own Stripe account credentials, stored and accessed only on the server; no Stripe Connect or platform account flow is introduced.
- [x] The server creates one-time payment and recurring subscription Checkout sessions from trusted purchase or plan details, not client-supplied prices or currency.
- [x] Checkout requests are runtime-validated; prices, currencies, and purchase or plan details are resolved from server-owned data.
- [x] Only signature-verified webhook events, validated against the unmodified request body, can report payment or subscription state; browser redirects alone cannot mark a purchase paid or membership active.
- [x] Stripe session-creation requests use idempotency keys, and duplicate or out-of-order webhook events cannot trigger duplicate processing or incorrect state changes.
- [x] Focused provider tests cover both Checkout modes, webhook signature verification, idempotency, and duplicate/out-of-order event handling.
- [x] The initial integration supports one-time CAD card payments and recurring CAD card subscriptions through Stripe Billing; Canadian PAD and other payment methods are out of scope.
- [x] Automated CI tests are credential-free and mock-based, live-mode API keys are rejected by the provider, and tests never submit real payment details or move real funds.

## Tasks
- [x] Add the official Stripe Node SDK and define safe server-side configuration.
  - [x] Add the `stripe` package; use hosted Checkout without a browser Stripe SDK.
  - [x] Keep credentials in private runtime configuration and initialize the client lazily so builds do not require payment secrets.
  - [x] Pin Stripe Node SDK 23.2.0 and its matching API version; use thin webhook events for Checkout and Billing.
- [x] Prototype a developer-only one-time Checkout session that cannot use live Stripe credentials.
  - [x] Create a fixed $5.00 CAD card Checkout Session without accepting client-supplied prices or product details.
  - [x] Return the hosted Checkout URL without recording a purchase or changing membership entitlements.
  - [x] Persist the sandbox checkout and server-defined item snapshot, using its local checkout ID as the provider idempotency key.
  - [x] Display successful return status from checkout history updated by a signature-verified event and paid Stripe session.
  - [x] Document the server-only sandbox key configuration and the prototype's limitations.
- [x] Prototype a developer-only recurring Checkout session that cannot use live Stripe credentials.
  - [x] Create a fixed $5.00 CAD monthly subscription Checkout Session without accepting client-supplied prices, product details, or billing interval.
  - [x] Return the hosted Checkout URL without recording a subscription or changing membership entitlements.
  - [x] Document the route and sandbox-only behavior.
- [x] Add a dedicated provider-neutral Developer Payments page for both sandbox Checkout prototypes.
  - [x] Show fixed sandbox items in a cart selector before starting Checkout.
  - [x] Display verified, pending, expired, and cancelled results without recording purchases or entitlements.
  - [x] Test cart selection, confirmation states, and Checkout controls with stubbed responses.
- [x] List previous sandbox checkouts with explicit resume and retry actions.
  - [x] List only the authenticated developer's Stripe checkout attempts.
  - [x] Resume open sessions, retry expired or failed attempts from their stored item snapshots, and prevent restarting completed sessions.
  - [x] Set sandbox checkout status from a stored signed event and Stripe's current session, completing only when paid.
  - [x] Test history access, session resume, retry behavior, and completed-session protection.
- [x] Implement the shared server-side Checkout creation and verified Stripe event handling for the current sandbox flow.
  - [x] Validate request fields with the ClassicForum Validator and use server-owned Checkout items and prices.
  - [x] Create one-time and recurring Checkout sessions with stable idempotency keys.
  - [x] Verify webhook signatures against the raw request body, persist verified event metadata, deduplicate retries, and update only the local sandbox checkout status after Stripe confirms payment.
  - [x] Expose verified Stripe event and resource details through the provider-neutral workflow contract used by Tickets 0170, 0198, and 0200.
    - [x] Retrieve and normalize current Checkout Session, Invoice, and Subscription resources for supported lifecycle events.
    - [x] Return verified event details and any matching local Checkout from PaymentService without applying purchase or membership effects.
    - [x] Persist optional normalized resource snapshots alongside verified event metadata.
    - [x] Document the settled one-time purchase and invoice-paid stipend event contracts.
- [x] Validate the Checkout/provider foundation without live charges; defer purchase effects to Ticket 0170, membership lifecycle effects to Ticket 0198, and voluntary refund/cancellation effects to Ticket 0200.
  - [x] Add a unit test verifying that the prototype rejects missing, malformed, and live-mode Stripe keys.
  - [x] Add a server test verifying that unauthenticated and non-developer requests cannot access the prototype endpoint.
  - [x] Test PaymentService orchestration and StripePaymentProvider Checkout parameter mapping.
  - [x] Test monthly subscription mode and recurrence mapping, plus developer-only route access.
  - [x] Test the Developer Payments page checkout controls and non-authoritative return notices.
  - [x] Test that the shared checkout endpoint validates mode and rejects client-supplied pricing.
  - [x] Test that successful returns derive status and amount from stored checkout history.
  - [x] Test normalized Checkout, Invoice, and Subscription resource snapshots and reject live-mode resources.
  - [x] Test valid raw-body signatures and reject signatures created with the wrong webhook secret.
  - [x] Test that webhook requests without a signature are rejected.
  - [x] Add provider-level tests for webhook duplicate handling and event ordering.
    - [x] Verify duplicate event IDs are acknowledged without duplicate processing.
    - [x] Verify distinct out-of-order verified events are stored independently without applying purchase or membership effects before their lifecycle workflows are implemented.
  - [x] Keep automated CI tests credential-free and mock-based; reserve dedicated Stripe sandboxes for manual lifecycle testing.
  - [x] Exercise a successful hosted Checkout payment and verify its signed webhook updates local checkout history.
  - [x] Forward thin events to the local webhook, configure the sandbox signing secret, and verify a signed sandbox event.

## Notes
- This ticket owns Stripe provider mechanics only: server-side Checkout creation, signature verification, event deduplication, and normalized provider resources. It does not own purchase accounting, membership benefits, refund policy, or cancellation policy.
- Stripe was recommended in Ticket 0171 and is selected here for the initial one-time checkout and recurring billing integration.
- The official server-side Node package is `stripe`, with maintained TypeScript types. Hosted Checkout uses Checkout Sessions in `payment` or `subscription` mode; no browser SDK is needed for this flow.
- `PaymentService` selects and constructs the configured provider and coordinates provider-neutral workflows. `CheckoutManager` owns Checkout persistence, while `PaymentEventManager` owns standalone provider-event persistence. `StripePaymentProvider` is the current adapter.
- Ticket 0170 owns one-time purchase effects; Ticket 0165 records membership policy, Ticket 0198 owns recurring lifecycle and provider-originated reversal review, and Ticket 0200 owns voluntary refunds and member-requested cancellations.
- Purchase, membership, and voluntary-operation effect tests belong to their owning tickets; they do not block this provider-foundation ticket.
- The webhook endpoint verifies the raw request, persists the provider-neutral event envelope and optional related-object and resource snapshots, and acknowledges duplicates. It updates a matching checkout to complete only when Stripe's retrieved current session is paid, or expired when the session is expired. Downstream workflows apply purchase or membership effects using that verified state.
- The original fixed-item Developer Payments prototype has been retired after the Store token-product workflow became the Stripe Checkout sandbox exercise. Keep Store purchase recovery and history in the Store; recurring membership Checkout and its return-state handling belong to Ticket 0198.
- Ticket 0165 defines refund/reversal policy. Ticket 0198 owns verified provider-originated reversals and dispute review; Ticket 0200 owns application-initiated voluntary refunds and member-requested cancellations. Fraud-risk workflows remain outside this scope.
- The webhook secret is optional for creating test Checkout Sessions, but required to verify webhook events; the return page remains pending until a signed event updates checkout history.
- Each self-hosted community remains responsible for its own Stripe account, processor fees, and payouts; this ticket does not define managed-service pricing or Connect onboarding.
- Managed/hosted Stripe Connect support is tracked separately in Ticket 0194.
- Ticket 0020 supplies the checkout feature-flag foundation; Ticket 0170 owns one-time purchase lifecycle, fulfillment, and reward accounting; Ticket 0196 owns the Product catalog; Ticket 0165 records membership policy; Ticket 0198 owns verified membership lifecycle and provider-originated reversals; Ticket 0200 owns voluntary refunds and member-requested cancellations.
- One-time purchase offers and the monthly membership baseline both use CA$5 for 1,024 tokens. One-time credits require a verified paid Checkout Session; recurring credits require a verified paid invoice. Approved refund/reversal policies are in Ticket 0165, provider-originated handling is in Ticket 0198, and voluntary refund/cancellation operations are in Ticket 0200.
- The CA$5 baseline reduces the share taken by Stripe's fixed CA$0.30 card-processing fee; percentage card-processing and Billing fees also apply and should be rechecked before launch.
- Ticket 0171 notes that Stripe Billing pay-as-you-go adds a 0.7% fee on Billing volume and monthly subscription-plan pricing is unavailable to customers located in Quebec; confirm current pricing and eligibility before launch.
- Use Stripe sandboxes for automated and manual payment testing; sandbox transactions do not move funds. For Connect testing, create connected test accounts under the same platform sandbox; capability gating still needs application-level tests. Keep live credentials out of CI and local test processes.
- Stripe is pinned to Node SDK 23.2.0 and API version `2026-11-18.endive`. The webhook handler accepts thin event notifications, as Stripe recommends them for new integrations; thin notifications are unversioned, so lifecycle processing must retrieve the related Stripe resource when needed. Snapshot events are not accepted by this endpoint.
- Official references reviewed 2026-12-06: [Node SDK 23.2.0](https://github.com/stripe/stripe-node/releases/tag/v23.2.0), [Checkout](https://docs.stripe.com/checkout/quickstart?lang=node), [sandboxes](https://docs.stripe.com/sandboxes), [payment testing](https://docs.stripe.com/testing), [Billing tests](https://docs.stripe.com/billing/testing), [webhook handling](https://docs.stripe.com/webhooks), [event formats](https://docs.stripe.com/events/how-events-work#event-formats), [thin event types](https://docs.stripe.com/api/v2/core/events/event-types), [idempotency](https://docs.stripe.com/api/idempotent_requests), and [API versioning](https://docs.stripe.com/sdks/set-version).

## Relevant Files
- package.json
- yarn.lock
- nuxt.config.ts
- scripts/stripe-listen.mjs
- docs/.env.example
- docs/API.md
- docs/Hosting.md
- server/api/store/checkout.ts
- server/api/store/purchases.ts
- server/api/store/purchases/resume.post.ts
- server/api/store/purchases/retry.post.ts
- app/pages/store/offers.vue
- app/pages/store/purchases.vue
- server/api/webhooks/stripe.post.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentEventManager.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- shared/types/payments.ts
- tests/
- tests/unit/payments.unit.test.ts
- tests/unit/payment-webhook.unit.test.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/stripe-checkout-diagnostic.server.test.ts

## Progress Log
- 2026-12-09: Clarified that this ticket ends at verified provider evidence and normalized resources; all purchase, membership, reversal, and voluntary-operation effects remain with their owning workflow tickets.
- 2026-12-08: Clarified current ownership: Ticket 0170 covers one-time purchase effects, Ticket 0165 records membership policy, and Ticket 0198 tracks membership lifecycle implementation and validation. Earlier 2026-12-07 entries record intermediate assignments.
- 2026-12-07: Reassigned the remaining declined, authentication-required, cancellation, renewal, and renewal-failure sandbox checks from Ticket 0170 to Ticket 0165; refund policy remains to be defined there.
- 2026-12-07: Retired the fixed-item Developer Checkout prototype; Store token products and purchase history are now the one-time Stripe sandbox workflow.
- 2026-12-07: Completed the Checkout/provider foundation; moved remaining declined, authenticated, cancellation, renewal, and renewal-failure sandbox checks to Ticket 0170.
- 2026-12-07: User confirmed successful sandbox Checkout and signed webhook delivery locally; provider, webhook, and Stripe server tests (37/37, 3/3, 18/18) and typecheck passed. CI remains credential-free and mock-based; remaining manual lifecycle cases are open.
- 2026-12-07: User confirmed local Stripe CLI thin-event forwarding and a signed sandbox webhook succeeded.
- 2026-12-07: Completed server-side Checkout request validation and confirmed focused payment and Stripe server tests plus typecheck; dedicated sandbox lifecycle testing remains open.
- 2026-12-07: Removed the redundant checkout-confirmation endpoint; the return page now derives results from user-scoped checkout history, whose status is updated only by verified webhook processing.
- 2026-12-07: Split checkout continuation into explicit resume and retry operations. Resume only handles open sessions and never creates a replacement; retry accepts only expired or failed checkouts, and completed checkouts are rejected.
- 2026-12-07: Made webhook processing atomically persist verified events and update matching sandbox checkout status from the current paid or expired Checkout Session; confirmation now reads that status. Focused payment unit tests, typecheck, and disposable SurrealDB transaction probe passed.
- 2026-12-07: Added optional flexible `paymentEvent.resource` persistence for normalized Checkout Session, Invoice, and Subscription snapshots; validated fresh schema, upgrade from v2026.7.1, and migration replay.
- 2026-12-07: Removed the unused generic Checkout creator and redundant Stripe resource-shape validation; raw-body signature verification and test-mode checks remain.
- 2026-12-07: Added a provider-neutral verified-event result with current Checkout, Invoice, and Subscription snapshots for downstream workflows; no purchase or membership effects are applied.
- 2026-12-07: Settled current membership benefits, cancellation, rollover, and token-cap policies with Ticket 0165; kept business lifecycle effects in their owning tickets.
- 2026-12-07: Added a provider-neutral workflow Checkout creator that returns the local checkout ID and hosted session without taking ownership of purchase or membership effects.
- 2026-12-07: Revised the one-time and recurring payment baseline to CA$5 for 1,024 tokens; supersedes the earlier CA$1/256-token pricing decision.
- 2026-12-07: Documented settled one-time purchase and invoice-paid membership contracts; remaining membership policy decisions still gate lifecycle effects.
- 2026-12-07: User confirmed Checkout continuation works in an external browser; the shared browser remained on skeletons during inspection, and no payment was submitted in that diagnostic.
- 2026-12-07: Aligned the local Stripe CLI command with Stripe's current thin-event forwarding syntax.
- 2026-12-07: Confirmed that one-time and recurring payments both convert CA$1 to 256 tokens; refunds and token revocation are deferred.
- 2026-12-07: Added unit coverage confirming duplicate acknowledgment and inert persistence of out-of-order verified events; purchase and membership effects remain deferred.
- 2026-12-06: Made sandbox checkout history show completion only after a stored signed event and Stripe confirms a paid session.
- 2026-12-06: Added developer checkout history with safe resume/retry behavior for incomplete sandbox sessions.
- 2026-12-06: Documented how to obtain and configure the local Stripe CLI webhook signing secret.
- 2026-12-06: Split payment database access into PaymentManager and provider-facing workflow orchestration into PaymentService.
- 2026-12-06: Added a fixed-item developer sandbox cart and webhook-gated Checkout confirmation; confirmations remain read-only.
- 2026-12-06: Pinned Stripe SDK/API versions and selected thin webhook events for the supported Checkout/Billing event families.
- 2026-12-06: Unified Checkout return URLs with separate `checkout` status and `mode` parameters.
- 2026-12-06: Added a dedicated provider-neutral Developer Payments page with informational return notices.
- 2026-12-06: Added a developer-only monthly subscription Checkout prototype using fixed sandbox CAD pricing.
- 2026-12-06: Added sandbox webhook signature verification and acknowledgment without lifecycle or persistence side effects.
- 2026-12-06: Approved and implemented checkout persistence plus provider-scoped webhook-event deduplication; lifecycle effects remain deferred to Tickets 0170 and 0165.
- 2026-12-06: Added the provider-neutral PaymentProvider contract and StripePaymentProvider implementation behind PaymentManager.
- 2026-12-06: Started implementation with a test-mode-only, developer-gated Checkout prototype behind PaymentManager.
- 2026-12-06: Added Stripe SDK, sandbox safety, request validation, and layered test planning based on official documentation.
- 2026-12-06: Expanded the integration scope to include recurring Stripe Billing subscriptions.
- 2026-12-06: Ticket created.
