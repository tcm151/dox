# Ticket 0275: Support Digital Downloads and Merchandise in the Store

## Status
- State: Planned
- Priority: Medium
- Next: Define the first digital-download sale from catalog setup through paid delivery and refund handling, then review the fulfillment rules before implementation.

## Goal
Extend the Store beyond tokens and memberships so operators can sell digital downloads, physical merchandise, and other one-time products with supported fulfillment workflows.

## Requirements
- [ ] Administrators can configure and publish versioned offers with validated fields for each supported product type. The Store only offers active, correctly configured products with an implemented fulfillment path.
- [ ] Checkout uses server-owned prices and product terms and preserves the purchased version, quantity, and fulfillment details. Later catalog edits or archival do not change existing orders.
- [ ] Only verified payment starts fulfillment. Retries and duplicate or out-of-order provider events do not grant duplicate downloads or create duplicate shipments. Paid orders that cannot be fulfilled stay visible for recovery.
- [ ] Buyers can access their own paid downloads from purchase history. Unpaid orders and other accounts cannot access the files, and confirmed refunds follow the approved download access policy.
- [ ] Merchandise orders validate availability and supported destinations, show the full price before payment, and collect only the delivery information needed. Operators can record shipping progress and buyers can see their order status separately from payment status.
- [ ] Refunds, disputes, and failed or partial fulfillment have explicit outcomes per product type. Existing token and membership behavior and the test-mode payment boundary remain unchanged.

## Tasks
- [ ] Define the digital-download and merchandise policies, including download access and revocation, stock and reservation rules, supported destinations, shipping and tax calculation, returns, and operator recovery.
- [ ] Extend the catalog and one-time Checkout to support explicitly implemented product types while keeping catalog editing, payment state, and fulfillment responsibilities separate.
- [ ] Deliver digital downloads first to validate the paid-order flow, then add merchandise with operator-managed shipment tracking.
- [ ] Add focused coverage for unpaid and duplicate events, cross-account download attempts, catalog version changes, out-of-stock orders, and refund or fulfillment recovery. Update the Store API and operator guidance.

## Notes
- Ticket 0196 established the versioned catalog, and Ticket 0170 established verified one-time token fulfillment. Reuse those foundations without applying wallet credit or membership rules to merchandise and downloads.
- Additional configurable product types need explicit validation and fulfillment behavior. A catalog entry alone does not make a product purchasable.
- Initial scope is one-time, test-mode purchases. Mixed carts, carrier integrations, and live sales are not assumed and need separate decisions.

## Relevant Files
- app/pages/store/products/editor.vue
- app/pages/store/offers.vue
- app/pages/store/purchases.vue
- server/api/store/checkout.ts
- server/utils/payments/ProductManager.ts
- server/utils/payments/CheckoutManager.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/RefundManager.ts
- shared/types/payments.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/store-products.browser.test.ts
- docs/API.md
- docs/Payments.md

## Progress Log
- 2026-12-22: Ticket created.
