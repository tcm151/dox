# Ticket 0203: Protect Payment Capabilities While Obligations Remain

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define race-safe disable guards against wallet, pending-credit, and membership records.

## Goal
Prevent administrators from disabling token use or subscription capabilities while current balances or nonterminal obligations still rely on them. Keep one-time product sales independently controllable, and keep checkout available as a kill switch while Store is enabled without disrupting the processing or management of existing payment records.

## Requirements
- [ ] Disabling token use is rejected while any account has a nonzero token balance, a verified paid token credit awaiting retry, or a pending, active, or overdue membership.
- [ ] Disabling subscriptions is rejected while a membership Checkout reservation is creating or open, a completed Checkout is awaiting subscription linkage, or a membership subscription is pending, active, or overdue.
- [ ] Store and one-time product-sales capabilities remain independently disableable while obligations exist; disabling them affects new offers or sales only.
- [ ] Checkout is available as a kill switch while Store is enabled; disabling Store also turns checkout off, and re-enabling Store leaves checkout off until explicitly enabled.
- [ ] The server enforces these rules authoritatively and atomically. Rejected updates return a clear explanation in Admin Settings, persist none of the attempted settings changes, and expose no per-user or provider payment details.
- [ ] Existing paid-credit retries, verified payment events, membership benefits, and payment management, refund, and cancellation workflows continue regardless of these settings; disabling a capability does not delete, revoke, cancel, or suppress existing obligations.
- [ ] Focused credential-free tests cover each blocker and allowed switch, terminal-state release, rejected-update atomicity, and race-safe handling of concurrent obligation creation and disable attempts.

## Tasks
- [ ] Trace the authoritative wallet, deferred-credit, membership reservation, and subscription state queries; define the race-safe guard boundary.
- [ ] Enforce the disable guards in the server settings update path while preserving independent product-sales controls and the Store-to-checkout dependency.
- [ ] Show an actionable blocker explanation in the Admin Settings save experience.
- [ ] Add focused server and browser coverage for blocked and allowed changes, existing-workflow preservation, and concurrent updates.
- [ ] Update API and Architecture documentation to describe the disable guards and switch boundaries.

## Notes
- Tokens are fungible, so any nonzero wallet balance blocks disabling token use regardless of whether tokens were purchased, earned, or awarded. Do not add paid-versus-earned attribution.
- Include the existing membership Checkout reservation states: creating/open Checkouts and completed Checkouts awaiting subscription linkage, in addition to pending, active, and overdue subscriptions.
- Ticket 0201 defines capability settings as gates on new actions while preserving existing payment processing and management. This ticket adds disable guards without changing those existing-workflow guarantees.
- Refund and cancellation controls remain available under Ticket 0200, including when new sales or membership signup capabilities are disabled.
- Disabling Store turns off checkout; turning Store back on must not implicitly resume new purchases.
- Related work: Ticket 0170, Ticket 0198, Ticket 0200, and Ticket 0201.

## Relevant Files
- docs/tickets/completed/0170-store-purchase-and-reward-accounting.md
- docs/tickets/completed/0198-membership-lifecycle-and-provider-originated-reversals.md
- docs/tickets/completed/0201-configurable-payment-features-and-token-economy.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- app/pages/admin/settings.vue
- app/utils/settings.ts
- shared/types/index.ts
- server/utils/SettingsManager.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- server/utils/payments/SubscriptionPurchaseWorkflow.ts
- server/utils/payments/SubscriptionService.ts
- tests/sequential/18-settings.server.test.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/admin-settings.browser.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-09: Clarified that disabling Store also disables checkout.
- 2026-12-09: Ticket created.
