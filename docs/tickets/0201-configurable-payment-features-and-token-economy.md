# Ticket 0201: Configurable Payment Features and Token Economy

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define the AppSettings capability hierarchy and defaults for Store, tokens, product sales, subscriptions, and memberships.

## Goal
Give community administrators explicit controls over the payment and token features their community offers. Enforce those controls in both the user interface and server workflows without charging for enabled media uploads when token charging is disabled or disrupting already-paid membership benefits.

## Requirements
- [ ] AppSettings provide clear, validated controls for Store availability, token use, one-time product sales, subscriptions, and memberships, with documented dependencies and defaults.
- [ ] Each disabled capability is unavailable through both the UI and direct API requests; narrower feature switches cannot bypass the existing global checkout setting.
- [ ] Disabling token use prevents new token purchases, awards, referral rewards, and token charges. Supported media uploads remain available without a token debit when their upload features are enabled.
- [ ] Existing token balances and payment history are preserved when a feature is disabled; verified events and previously created paid checkouts continue to be processed.
- [ ] Verified paid invoices for existing memberships continue to grant their contracted token stipends when token use is disabled. Disabling a membership or subscription setting does not automatically cancel an existing provider subscription.
- [ ] Fresh-schema defaults, migrations, shared types, SettingsManager validation, admin controls, and runtime behavior agree.
- [ ] Credential-free tests cover each disabled path, free media uploads, paid membership stipends, and unaffected existing payment fulfillment.

## Tasks
- [ ] Define the payment-feature toggle hierarchy, defaults, and behavior when a setting is disabled.
- [ ] Extend the AppSettings contract, validation, database schema/migration, and Admin Settings controls.
- [ ] Enforce the settings in Store navigation and pages, checkout APIs, product and subscription workflows, token actions, and media uploads.
- [ ] Add focused server and browser coverage, then update API and Architecture documentation.

## Notes
- Ticket 0020 established the checkout feature flag; Ticket 0170 implemented one-time token purchase accounting; Ticket 0196 added the versioned product catalog; Tickets 0165 and 0198 define recurring membership benefits and lifecycle.
- `media.tokens.enabled` is currently described as reserved and does not consistently gate token workflows. Define its relationship to the token-economy setting rather than assuming it already makes uploads free.
- Awards require tokens and must be unavailable when token use is disabled. Free media uploads must still respect media type, size, and publishing settings.
- Disabling a setting gates new user-initiated actions; it must not delete balances/history, suppress verified provider events, revoke already-paid benefits, or silently cancel an existing subscription.
- Product catalog records remain intact when sales are disabled. This ticket gates feature availability; it does not implement refunds or provider-side cancellation.

## Relevant Files
- app/pages/admin/settings.vue
- app/components/system/Navbar.client.vue
- app/pages/store.vue
- app/utils/settings.ts
- shared/types/index.ts
- server/utils/SettingsManager.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/api/store/checkout.ts
- server/utils/payments/PaymentManager.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- server/utils/payments/SubscriptionPurchaseWorkflow.ts
- server/utils/payments/SubscriptionService.ts
- server/api/image/upload.ts
- server/api/audio/upload.ts
- server/utils/ContentManager.ts
- server/api/user/[id]/award.ts
- server/api/profile/referral.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/10-media.server.test.ts
- tests/parallel/media.server.test.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-09: Ticket created.
