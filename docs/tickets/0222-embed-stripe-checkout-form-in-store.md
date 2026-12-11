# Ticket 0222: Embed Stripe Checkout Form in Store Purchase Flows

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Trace every current Store Checkout creation, resume, and retry path and confirm the embedded-form API contract.`

## Goal
Replace hosted Stripe Checkout redirects with Stripe's embedded Checkout Form for Store token purchases and memberships. Preserve the existing server-owned pricing, purchase and membership workflows, and verified webhook authority.

## Requirements
- [ ] New one-time and subscription Checkout Sessions use `ui_mode: "form"` and the configured Checkout parameters: `billing_address_collection: "auto"`, `phone_number_collection: { enabled: false }`, `automatic_tax: { enabled: false }`, `submit_type: "auto"`, and `integration_identifier: "custom_embedded_web_0001"`.
- [ ] Checkout `mode` and line items remain derived from server-owned purchase or membership data; `payment_method_collection: "always"` is included only for subscriptions. Existing application parameters, metadata, and idempotency behavior are preserved.
- [ ] The existing suitable success destination becomes `return_url`, retaining `{CHECKOUT_SESSION_ID}`; embedded sessions no longer send `success_url` or `cancel_url`.
- [ ] Checkout APIs return the Stripe `client_secret` and the local checkout identifier needed by existing workflows, not a hosted redirect URL. Resuming an open Checkout reuses its existing provider session.
- [ ] Token-cart checkout, membership checkout, and purchase-history resume/retry render the Stripe form in the website rather than navigating to hosted Checkout.
- [ ] Stripe.js is loaded directly from `https://js.stripe.com/dahlia/stripe.js`, not bundled or self-hosted. The public key is supplied through public runtime configuration; the secret key remains server-only.
- [ ] The mounted form uses the configured appearance and expanded layout, submits through `checkout.loadActions()` and `actions.confirm()`, and presents loading and error states without duplicate submissions.
- [ ] Browser return information remains non-authoritative: only the existing verified provider-event workflow can update payment, purchase, or membership state.
- [ ] `STRIPE_INTEGRATION_TODO.md` documents configured parameters, any values still requiring replacement, setup and test-mode guidance, project structure, the flow, and remaining fulfillment or product setup.
- [ ] Mocked tests cover one-time and subscription creation, parameter preservation, initial checkout, resume/retry, confirmation errors, and the absence of hosted redirects. No test submits real payment details or moves real funds.

## Tasks
- [ ] Trace the existing server and Store client flows, then confirm Stripe API and Checkout Form SDK compatibility before implementation.
- [ ] Update Checkout Session creation and the provider/client-secret response contract.
  - [ ] Apply the configured embedded-form parameters while preserving server-derived items, mode, app-owned metadata, and idempotency.
  - [ ] Return the existing suitable success destination as `return_url`; remove the parameters that only apply to hosted Checkout.
  - [ ] Update initial and resumed Checkout contracts to provide a client secret without creating a replacement session when resuming.
- [ ] Integrate the embedded form in Store flows.
  - [ ] Load Stripe.js and configure the public publishable key without exposing the server secret.
  - [ ] Mount the form for token-cart and membership checkouts.
  - [ ] Mount the same form for open-checkout resume and eligible retry flows in purchase history.
  - [ ] Wire confirmation, loading, error, and return handling while preserving current server-authoritative payment state.
- [ ] Add focused provider, API, and browser tests for both payment modes and all Store entry points.
- [ ] Create `STRIPE_INTEGRATION_TODO.md` with the required configuration, setup, testing, and remaining-work guidance.

## Notes
- Ticket 0223 established the Stripe provider integration; Ticket 0216 centralized Checkout creation. Ticket 0198 owns membership lifecycle effects, Ticket 0220 owns open-Checkout cancellation, and Ticket 0221 covers payment-action confirmations. These workflows remain separate from this embedded-form change.
- The current Stripe Node SDK is pinned to 23.2.0 and the provider API version is `2026-11-18.endive`. Confirm Checkout Form support against the attached integration guide; upgrade the server SDK and browser integration together only if required.
- Preserve the current webhook authority and Checkout idempotency. Do not mark a purchase paid or a membership active from the browser confirmation or return URL.

## Relevant Files
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/PaymentService.ts
- server/api/store/checkout.ts
- server/api/store/subscriptions/checkout.post.ts
- server/api/store/purchases/resume.post.ts
- server/api/store/purchases/retry.post.ts
- shared/types/payments.ts
- nuxt.config.ts
- app/pages/store/cart.vue
- app/pages/store/offers.vue
- app/pages/store/purchases.vue
- docs/API.md
- docs/Hosting.md
- docs/.env.example
- tests/parallel/stripe.server.test.ts
- tests/sequential/32-store-cart.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts
- STRIPE_INTEGRATION_TODO.md

## Progress Log
- 2026-12-11: Ticket created.
