# Ticket 0196: Versioned Product Catalog and Store Administration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Provide an administrator-managed, versioned Product catalog for tokens, merchandise, digital rewards, and membership tiers. Keep checkout terms server-owned and preserve the exact product and fulfillment terms on each checkout item.

## Requirements
- [x] Product records use generated IDs, open-ended `type` categories, stable `key` values unique by version, draft-by-default status, separate billing terms, and flexible fulfillment data.
- [x] Fresh installs and upgrades seed the same four token offers and draft Community membership offer without overwriting administrator edits.
- [x] Administrators can create and edit drafts, create a new version from an existing product, publish a draft while archiving its active predecessor, and archive products.
- [x] Public catalogs expose only active supported token and membership offers; unsupported product types remain unavailable for purchase until their fulfillment workflows exist.
- [x] Checkout resolves price, billing, and fulfillment from an active server-owned Product and snapshots the product reference, type, fulfillment, and applicable subscription interval.
- [x] Product edits, version changes, and archival do not rewrite existing Checkout snapshots; purchase and membership effects remain in their owning workflow tickets.
- [x] Membership Products supply active offers and Checkout snapshots only; verified lifecycle and provider-originated reversals belong to Ticket 0198, while voluntary refunds and member-requested cancellations belong to Ticket 0200.
- [x] Focused tests cover catalog administration, publication/version transitions, active-offer reads, checkout validation, snapshot-based fulfillment, and relevant UI flows.

## Tasks
- [x] Align shared Product and Checkout contracts with the approved Product-table schema.
- [x] Extend ProductManager with catalog reads, validated draft creation and editing, version creation, publication, and archival.
- [x] Add authorized administrator APIs and a Product catalog editor.
- [x] Resolve token and membership offers and checkout requests from active Products; remove startup catalog creation.
- [x] Preserve checkout snapshots through verified fulfillment and retry paths without enabling unsupported fulfillment types.
- [x] Add focused tests and update API and Architecture documentation.
  - [x] Add focused server and unit coverage for catalog administration, publication/version transitions, active-offer reads, checkout validation, and snapshot-based fulfillment.
  - [x] Add focused browser coverage for the catalog editor and membership Store flows.
    - [x] Cover product list/editor navigation at mobile and desktop widths.
    - [x] Cover type-specific billing and fulfillment generation and decimal price conversion.
    - [x] Cover weekly, monthly, and yearly membership billing intervals.
    - [x] Cover the membership Store flow.
  - [x] Update API and Architecture documentation.

## Notes
- Ticket 0170 establishes the verified one-time token checkout and fulfillment flow.
- Checkout requests must not supply authoritative prices, currencies, or token amounts.
- Product record IDs are generated. Stable `key` plus `version` identifies catalog history; `type` identifies a category and is not unique.
- New and seeded Products remain `draft` until an administrator publishes them. Active product terms are changed by creating and publishing a new version, not by editing the active record.
- Product prices use minor units. Currency remains deployment-wide via `NUXT_PAYMENTS_CURRENCY` and is snapshotted on Checkout.
- Catalog support for arbitrary types does not imply purchase or fulfillment support. Only token purchases and the test-mode membership checkout foundation are enabled in this scope.
- Ticket 0165 records membership policy. Ticket 0198 owns invoice stipends, verified membership status, and provider-originated reversal handling; Ticket 0200 owns voluntary refunds and member-requested cancellations.
- Keep the wallet limit as the hard balance ceiling regardless of catalog configuration.

## Relevant Files
- app/pages/admin.vue
- app/pages/store.vue
- app/pages/store/products/editor.vue
- app/pages/store/products/index.vue
- app/pages/store/products/editor.vue
- app/pages/store/products/index.vue
- app/pages/store/offers.vue
- docs/API.md
- docs/Architecture.md
- shared/types/payments.ts
- server/api/admin/products/
- server/api/store/checkout.ts
- server/api/store/products.ts
- server/api/store/subscriptions/
- server/assets/schema.surql
- server/assets/migrations/2026.7.2.surql
- server/utils/payments/ProductManager.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- server/utils/payments/SubscriptionPurchaseWorkflow.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/store-products.browser.test.ts
- tests/parallel/admin.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-10: Fixed the Product editor Save Draft action: it now appears in the header for new products and submits the associated form. Browser coverage creates token and membership drafts through that visible control. `yarn.cmd typecheck` and `yarn.cmd test --file store-products.browser.test.ts` (4/4 browser tests; 12/12 including setup) passed. The shared app was inspected read-only; test data used the isolated test runner.
- 2026-12-09: Clarified that this ticket owns catalog records and Checkout snapshots only; purchase effects remain in Ticket 0170 and membership/refund effects remain in Tickets 0198 and 0200.
- 2026-12-08: Moved Product management to the admin-only Store routes `/store/products` and `/store/products/editor`; removed the Admin Products tab and legacy redirects, while stale Admin tab memory falls back to Users. Verified with `yarn.cmd typecheck`, `yarn.cmd test --file stripe.server.test.ts` (27/27), and `yarn.cmd test --file admin.browser.test.ts` (13/13).
- 2026-12-08: Added membership Store browser coverage for the configured offer terms, test-mode disclaimer, and mocked Checkout request/redirect. `yarn typecheck`, `yarn test --sequential` (142/142), `yarn test --file admin.browser.test.ts` (11/11), `yarn test --file feed.browser.test.ts` (20/20), and `yarn build` passed. The full `yarn test` run still has one unrelated navigation assertion expecting `.inbox-count` after the UI switched to `.icon-count-badge`; no Stripe sandbox or external provider calls were made.
- 2026-12-08: Added weekly, monthly, and yearly membership interval selection to the Product editor; verified that each cadence persists in a draft and checkout snapshot. `yarn typecheck`, `yarn test --file payments.unit.test.ts` (48/48), and `yarn test --file admin.browser.test.ts` (3/3) passed. Membership Store browser coverage remains.
- 2026-12-08: Updated the Product editor with supported type selection, generated type-specific billing and fulfillment, and major-unit price inputs; added browser coverage for both types and price conversion. `yarn typecheck` and `yarn test --file admin.browser.test.ts` passed (3/3 tests). Membership Store browser coverage remains.
- 2026-12-08: Split Admin Products into a catalog list at `/admin/products` and editor at `/admin/products/editor`. Added read-only browser coverage for opening an existing product and navigating to the new-draft editor. `yarn typecheck` and `yarn test --file admin.browser.test.ts` passed (2/2 tests); no horizontal overflow at 390px. Membership Store browser coverage remains.
- 2026-12-08: Implemented Product catalog persistence, administrator APIs/editor, active token and membership catalogs, and checkout-item snapshots. Fresh-schema, upgrade, and migration-replay probes passed. Verified with `yarn test --file payments.unit.test.ts` (46/46), `yarn test --file validator.unit.test.ts` (19/19), `yarn test --file stripe.server.test.ts` (21/21), and `yarn typecheck`. Admin catalog and membership Store browser coverage remains. No Stripe sandbox or external provider calls were made.
- 2026-12-07: Ticket created.
