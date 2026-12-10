# Ticket 0201: Configurable Payment Features and Token Economy

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Give community administrators a validated capability hierarchy for new Store and token-economy actions. Own the settings and their availability gates only; preserve existing payment management and verified lifecycle processing, including enabled media uploads when token charging is disabled and benefits already owed to members.

## Requirements
- [x] AppSettings provide clear, validated controls for Store availability, token use, one-time product sales, and membership subscriptions, with documented dependencies and defaults.
- [x] Each disabled capability is unavailable through both the UI and direct API requests; narrower feature switches cannot bypass the existing global checkout setting.
- [x] Disabling token use prevents new token purchases, awards, referral rewards, and token charges. Supported media uploads remain available without a token debit when their upload features are enabled.
- [x] Existing token balances, payment history, and recovery remain available when a feature is disabled; verified events and previously created paid checkouts continue to be processed.
- [x] Verified paid invoices for existing memberships continue to grant their contracted token stipends when token use is disabled. Disabling the subscription setting does not automatically cancel an existing provider subscription or hide existing-member refund/cancellation controls.
- [x] Refund and cancellation actions for existing payment records remain available when new sales or membership signup capabilities are disabled.
- [x] Fresh-schema defaults, migrations, shared types, SettingsManager validation, admin controls, and runtime behavior agree.
- [x] Credential-free tests cover each disabled path, free media uploads, paid membership stipends, and unaffected existing payment fulfillment.

## Tasks
- [x] Define the capability hierarchy, defaults, and behavior when a setting is disabled, distinguishing new-action gates from existing-payment management and verified event processing.
- [x] Extend the AppSettings contract, validation, database schema/migration, and Admin Settings controls.
- [x] Enforce settings at new-action boundaries in Store navigation/pages, checkout APIs, product and subscription checkout workflows, token actions, and media uploads; do not gate verified fulfillment, webhook processing, or recovery/management of existing payment records.
- [x] Add focused server and browser coverage, then update API and Architecture documentation.

## Notes
- Ticket 0020 established the global checkout flag. Ticket 0170 owns one-time purchase and referral accounting; Ticket 0196 owns Product catalog records and checkout snapshots; Ticket 0197 owns shared client award interactions; Ticket 0198 owns verified membership lifecycle and uncorrelated provider-reversal review; Ticket 0200 owns application-initiated voluntary refunds and member-requested cancellations.
- This ticket owns only AppSettings hierarchy, validation, and availability gates for new actions. It does not own catalog mutations, purchase/award/referral accounting, membership entitlements, provider events, voluntary refunds, or cancellation execution.
- `media.tokens.enabled` controls media-upload charges only when token use is enabled; otherwise, supported uploads remain free.
- Awards require tokens and must be unavailable when token use is disabled. Free media uploads must still respect media type, size, and publishing settings.
- Disabling a setting blocks new actions in that capability, not management or recovery of an existing payment. It must not delete balances/history, suppress verified provider events, revoke already-paid benefits, hide existing refund/cancellation controls, or silently cancel an existing subscription.
- Product catalog records remain intact when sales are disabled. This ticket gates feature availability; it does not implement refunds or provider-side cancellation.

## Relevant Files
- app/pages/admin/settings.vue
- app/components/system/Navbar.client.vue
- app/pages/store.vue
- app/pages/store/offers.vue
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
- server/api/award/[table]/[id].post.ts
- server/utils/EngagementManager.ts
- server/api/profile/referral.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/10-media.server.test.ts
- tests/parallel/media.server.test.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-10: Kept token-package and membership purchase gates independent on the combined Store offers page; the sequential membership test covers membership checkout while token sales are disabled. `yarn typecheck` and `yarn test --sequential` (156/156) passed.
- 2026-12-09: Consolidated membership sales availability under the subscriptions setting.
- 2026-12-09: Completed configurable payment capability gates and client settings helpers; `yarn typecheck`, `yarn test` (549/549), and `yarn build` passed.
- 2026-12-09: Narrowed this ticket to capability configuration and new-action gates; linked the shared award interaction and verified membership lifecycle as prerequisites and preserved existing payment management when features are disabled.
- 2026-12-09: Ticket created.
