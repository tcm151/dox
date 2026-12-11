# Ticket 0221: Add Confirmations to Important Payment Actions

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Inventory payment-related actions and classify which require confirmation.`

## Goal
Prevent accidental financial or membership changes by showing clear, action-specific confirmation before high-impact payment operations are submitted. Preserve the existing payment workflows and use the application's popup and event pattern.

## Requirements
- [ ] Inventory payment-related actions that can change provider state, payment records, wallet balances, membership state, or product availability; classify each as requiring confirmation or document why it is excluded.
- [ ] Every in-scope action shows an application popup before its existing operation runs, including checkout and invoice refunds, membership and open-Checkout cancellations, and payment recovery decisions that affect local records or balances.
- [ ] Each popup explains the specific action and its consequences, including relevant amount, wallet or membership effects, timing, and whether it requests a provider operation or only reconciles local state.
- [ ] Declining or dismissing a popup makes no API/provider request or state change; accepting invokes the existing operation once and preserves its authorization, processing, and error behavior.
- [ ] Focused browser tests cover acceptance and decline/dismissal for each action group and verify the corresponding request or lack of side effects.
- [ ] Confirmation UX does not change payment policy, provider-event authority, server authorization, or operation idempotency.

## Tasks
- [ ] Inventory payment-related actions in member and admin interfaces; record the in-scope actions and exclusions with rationale.
- [ ] Add confirmations to in-scope member payment actions.
  - [ ] Cover Checkout refunds, membership-invoice refunds, membership cancellation, and open-Checkout cancellation.
  - [ ] Replace the native browser confirmation for Checkout cancellation with the app popup/event workflow.
- [ ] Add confirmations to in-scope admin recovery, adjustment, catalog, or payment-setting actions identified by the inventory.
- [ ] Add focused browser coverage for confirm, decline/dismiss, request behavior, loading, and error handling.

## Notes
- The established popup workflow publishes `Trigger.showPopup` with a title, message, and accept callback; `app/app.vue` renders the shared `Popup`. Avoid native `window.confirm`.
- Tickets 0198, 0200, and 0220 own the underlying provider-event, refund/cancellation, and Checkout-expiration behavior. This ticket adds confirmation UX only.
- An admin recovery confirmation records a local decision based on provider evidence; it must not imply that the popup itself verifies or performs the provider operation.

## Relevant Files
- app/app.vue
- app/utils/events.ts
- app/components/containers/Popup.vue
- app/pages/store/purchases.vue
- app/components/store/PurchaseHistoryItem.vue
- app/components/lists/MembershipHistory.vue
- app/pages/store/recovery.vue
- app/pages/store/products/editor.vue
- app/pages/admin/settings.vue
- tests/sequential/33-store-purchases.browser.test.ts
- tests/parallel/admin-payment-recovery.browser.test.ts
- tests/parallel/store-products.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts

## Progress Log
- 2026-12-11: Ticket created.
