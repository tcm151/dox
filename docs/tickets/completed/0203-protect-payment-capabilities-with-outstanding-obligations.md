# Ticket 0203: Protect Payment Capabilities While Obligations Remain

## Status
- State: `Completed`
- Priority: `High`
- Next: None

## Goal
Prevent administrators from disabling token use or subscription capabilities while current balances or nonterminal obligations still rely on them. Keep one-time product sales independently controllable, and keep checkout available as a kill switch while Store is enabled without disrupting the processing or management of existing payment records.

## Requirements
- [x] Disabling token use is rejected while any account has a nonzero token balance or a verified paid token credit awaiting retry. Memberships remain purchasable independently, with stipends skipped while token use is disabled.
- [x] Disabling subscriptions is rejected while a membership Checkout reservation is creating or open, a completed Checkout is awaiting subscription linkage, or a membership subscription is pending, active, or overdue.
- [x] Store and one-time product-sales capabilities remain independently disableable while obligations exist; disabling them affects new offers or sales only.
- [x] Checkout is available as a kill switch while Store is enabled; disabling Store also turns checkout off, and re-enabling Store leaves checkout off until explicitly enabled.
- [x] A database function checks obligations in the same transaction that writes settings. Rejected updates return a clear explanation in Admin Settings, persist none of the attempted settings changes, and expose no per-user or provider payment details.
- [x] Existing paid-credit retries, verified payment events, and payment management, refund, and cancellation workflows continue regardless of these settings; disabling token use skips future membership stipends without changing membership lifecycle, existing balances, or previously applied stipends.
- [x] Focused credential-free tests cover each blocker and allowed switch, terminal-state release, rejected-update atomicity, standalone new-checkout assertions, and the documented concurrent referral/settings outcomes.

## Tasks
- [x] Trace the authoritative wallet, deferred-credit, membership reservation, and subscription state queries; define transactional disable-guard and new-purchase assertion boundaries.
- [x] Enforce the disable guards in the server settings update path while preserving independent product-sales controls and the Store-to-checkout dependency.
- [x] Show an actionable blocker explanation in the Admin Settings save experience.
- [x] Add focused server and browser coverage for blocked and allowed changes, existing-workflow preservation, and concurrent referral/settings outcomes.
- [x] Update API and Architecture documentation to describe the disable guards and switch boundaries.

## Notes
- Tokens are fungible, so any nonzero wallet balance blocks disabling token use regardless of whether tokens were purchased, earned, or awarded. Do not add paid-versus-earned attribution.
- Include the existing membership Checkout reservation states: creating/open Checkouts and completed Checkouts awaiting subscription linkage, in addition to pending, active, and overdue subscriptions, when disabling subscriptions.
- Ticket 0201 defines capability settings as gates on new actions while preserving existing payment processing and management. Token use and membership sales are independently enableable; paid invoices received while token use is disabled do not grant or queue a stipend.
- Refund and cancellation controls remain available under Ticket 0200, including when new sales or membership signup capabilities are disabled.
- Disabling Store turns off checkout; turning Store back on must not implicitly resume new purchases.
- New-checkout capability assertions remain standalone checks; a concurrent settings change may race with checkout persistence.
- Disabling token use or subscriptions calls a database function in the same transaction as the settings write. Referral claims update the same settings record in their transaction, so a concurrent referral reward conflicts with and is rechecked by the settings update.
- Existing-checkout recovery remains available after sale gates are disabled; it serves stored failed/expired checkouts and is distinct from creating a new purchase.
- 2026-12-11: User confirmed this ticket is a release blocker, selected and approved database-function guards inside the settings-write transaction, and confirmed existing-checkout recovery remains available. The earlier standalone-preflight decision is superseded.
- 2026-12-11: Updated the capability contract so token use and membership sales can be enabled independently. Nonzero balances and pending paid token credits still block disabling token use; nonterminal memberships do not block disabling token use but still block disabling subscriptions. Invoices paid while token use is disabled receive a skipped, unqueued stipend.
- Related work: Ticket 0170, Ticket 0198, Ticket 0200, and Ticket 0201.

## Relevant Files
- app/pages/admin/settings.vue
- server/utils/SettingsManager.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/ProductManager.ts
- server/utils/payments/SubscriptionManager.ts
- server/utils/repos/ReferralManager.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/10-media.server.test.ts
- tests/sequential/15-engagement.server.test.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/admin-settings.browser.test.ts
- tests/sequential/32-store-cart.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-11: Completed the transactional capability guards and acceptance evidence. `yarn.cmd test --server` passed (468/468), `yarn.cmd test --file admin-settings.browser.test.ts` passed (18/18 browser tests; 26/26 including setup), `yarn.cmd test --sequential` passed (39/39 browser tests; 162/162 including setup), and `yarn.cmd typecheck` passed. No provider operations were performed.
- 2026-12-11: `yarn.cmd test --server --keep-output` passed 462/462 and `yarn.cmd typecheck` passed; browser acceptance remains open after two Store-page test timeouts.
- 2026-12-11: User confirmed Ticket 0203 is a release blocker; transactional guards and focused validation are in progress.
- 2026-12-09: Clarified that disabling Store also disables checkout.
- 2026-12-09: Ticket created.
