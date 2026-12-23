# Ticket 0221: Add Confirmations to Important Payment Actions

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Prevent accidental financial or membership changes by showing clear, action-specific confirmation before high-impact payment operations are submitted. Preserve the existing payment workflows and use the application's popup and event pattern.

## Requirements
- [x] Inventory payment-related actions that can change provider state, payment records, wallet balances, membership state, or product availability; classify each as requiring confirmation or document why it is excluded.
- [x] Every in-scope action shows an application popup before its existing operation runs, including checkout and invoice refunds, membership and open-Checkout cancellations, and payment recovery decisions that affect local records or balances.
- [x] Each popup explains the specific action and its consequences, including relevant amount, wallet or membership effects, timing, and whether it requests a provider operation or only reconciles local state.
- [x] Declining or dismissing a popup makes no API/provider request or state change; accepting invokes the existing operation once and preserves its authorization, processing, and error behavior.
- [x] Focused browser tests cover acceptance and decline/dismissal for each action group and verify the corresponding request or lack of side effects.
- [x] Confirmation UX does not change payment policy, provider-event authority, server authorization, or operation idempotency.

## Tasks
- [x] Inventory payment-related actions in member and admin interfaces; record the in-scope actions and exclusions with rationale.
- [x] Add confirmations to in-scope member payment actions.
  - [x] Cover Checkout refunds, membership-invoice refunds, membership cancellation, and open-Checkout cancellation.
  - [x] Replace the native browser confirmation for Checkout cancellation with the app popup/event workflow.
- [x] Add confirmations to in-scope admin recovery, adjustment, catalog, or payment-setting actions identified by the inventory.
  - [x] Confirm Payment Review adjustment and recovery decisions.
  - [x] Confirm product publication and archival.
  - [x] Confirm payment capability changes in Admin Settings.
- [x] Add focused browser coverage for confirm, decline/dismiss, request behavior, loading, and error handling.

## Notes
- The established popup workflow publishes `Trigger.showPopup` with a title, message, and accept callback; `app/app.vue` renders the shared `Popup`. Avoid native `window.confirm`.
- Keep in-app payment copy provider-neutral. Describe what happens without naming the payment provider.
- Tickets 0198, 0200, and 0220 own the underlying provider-event, refund/cancellation, and Checkout-expiration behavior. This ticket adds confirmation UX only.
- Membership refund and cancellation requests check that the server-resolved target still matches the popup. Existing callers can omit that check; the request never selects a different target by ID.
- An admin recovery confirmation records a local decision based on provider evidence; it must not imply that the popup itself verifies or performs the provider operation.

## Action Inventory

| Where | Action | What to confirm |
| --- | --- | --- |
| Purchase History | Cancel an open Checkout | The shared popup explains that closing Checkout does not refund a payment or cancel a membership. Local status follows the verified expiration event. |
| Purchase History | Refund a token purchase | Confirm the full refund amount and currency. Explain that tokens granted by the purchase are reserved from the wallet while the refund is pending, when applicable. Do not promise success. |
| Purchase History | Refund the latest eligible membership invoice | Confirm the full invoice refund, the effect on any credited stipend, and that membership ends immediately only if the refund succeeds. |
| Purchase History | Cancel a membership without a refund | Confirm that renewal stops at the end of the paid period. Benefits last until then; there is no refund or token debit. |
| Payment Review | Debit a provider adjustment or resolve it without debit | Say which decision is being recorded. Debit removes the full credited token amount and can cancel pending token items for a Checkout. Resolving without debit closes review without changing the wallet. Neither action requests a new provider operation. |
| Payment Review | Record a verified refund or cancellation outcome | Recording a successful refund does not debit tokens again or issue another refund, but a successful invoice refund can trigger a membership cancellation request. Recording a failed or canceled refund can restore reserved tokens if the wallet has room and change a linked immediate cancellation in review to period-end. Recording a verified membership cancellation applies the confirmed timing locally. |
| Products | Publish a version or archive a product | Publish makes the version available and archives any active predecessor. Archiving an active product removes the offer; archiving a draft stops further editing of that version. Existing Checkouts keep their original terms. |
| Admin Settings | Save a change to Store, Checkout, token package sales, subscriptions, or token use | Confirm once on Save, only when one of these settings changes. Describe the affected offers, purchases, or token stipends. Turning off Store also turns off Checkout. Keep the existing server checks for outstanding obligations and provider readiness. |

### No Additional Popup

- Starting, resuming, or retrying a hosted Checkout does not take payment from the forum. Starting or retrying opens the hosted payment page; resuming can also report completion or record an already-expired session. Keep those flows separate from closing an open Checkout.
- **No Action; Keep in Review** records an audit decision but does not close review, change a wallet or membership, or contact the payment provider. Refresh, history, logs, and diagnostics do not resolve a payment.
- Draft creation, editing, versioning, and adding an unused membership tier do not publish an offer. Media upload token costs, awards, and referral rewards do not change payment or membership records. Leave those flows alone.
- The setup wizard already shows changed values in **Review Changes** before **Apply and Finish**. Do not add a second payment prompt to that flow. Ordinary settings saves without a payment capability change also need no popup.
- Direct admin refunds have an API but no current app button. Scheduled work, verified webhooks, and provider-console actions are outside this UI ticket.

### Implementation Order

Start with open-Checkout cancellation, then add the member refund and membership prompts. Follow with Payment Review decisions, catalog changes, and payment settings. The popup should call the existing guarded handler only on accept. In browser tests, check that decline and Escape send no mutation, and accept sends one request with the existing loading and error behavior.

## Relevant Files
- app/app.vue
- app/utils/events.ts
- app/components/containers/Popup.vue
- app/pages/store/purchases.vue
- app/components/store/PurchaseHistoryItem.vue
- app/components/lists/MembershipHistory.vue
- app/pages/store/recovery.vue
- app/pages/store/products/editor.vue
- app/pages/store/tiers.vue
- app/pages/admin/settings.vue
- app/components/admin/SetupTutorial.vue
- server/api/profile/membership/refund.post.ts
- server/api/profile/membership/cancel.post.ts
- docs/API.md
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts
- tests/parallel/admin-payment-recovery.browser.test.ts
- tests/parallel/admin-payment-adjustments.browser.test.ts
- tests/parallel/store-products.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts
- tests/parallel/store-membership-cancellation.browser.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-23: Pipeline 73 passed all 824 tests on `3e791027`, including the updated Payment Review case. Escape left the item in review without sending a resolution request, and accepting sent exactly one. This completes the confirmation UI work; the mocked tests do not verify live payment operations.
- 2026-12-22: Reviewed coverage for member actions, Payment Review, product versions, and payment settings. Added a mocked browser check for Resolve Without Debit: Escape leaves the item in review without sending a request, and accepting sends one resolution request. The test has not run yet.
- 2026-12-21: Pipeline run 56 passed the mocked Payment Review membership cancellation case on `ad471ca8`. No and Escape sent no write; Yes sent exactly one. This verifies the popup behavior, not a provider operation.
- 2026-12-18: Added mocked Payment Review checks for No and Escape sending no write, and Yes sending exactly one. Checked the selectors against the shared popup; CI pending.
- 2026-12-18: Payment confirmation cases passed in CI, including Admin Settings loading and error handling. Dismissal coverage for recording a verified membership cancellation is still missing.
- 2026-12-17: The user reported the full suite and typecheck passing before this test change. Extended the Admin Settings error case to check that the confirmation button stays busy and disabled while saving, then the popup closes and Save becomes available after the error. The updated case has not run.
- 2026-12-17: Kept decorative icons out of the button names in Admin Settings, the product editor, and Payment Review. Updated the existing exact-name checks. Browser verification is pending.
- 2026-12-17: Added one confirmation when saving payment capability changes in Admin Settings. Other saves go through directly. Added browser checks for decline, Escape, combined Store and Checkout changes, and payment errors after confirmation. Browser tests and typecheck have not run.
- 2026-12-17: Added confirmation before publishing or archiving a product version. The prompts identify the saved version and explain the effects on offers, drafts, and existing Checkouts. Added browser coverage for accept, decline, and Escape. Browser tests and typecheck have not run.
- 2026-12-17: Added confirmations for Payment Review debits, resolutions without debit, and verified refund and cancellation outcomes. Kept "No action" unchanged. Updated browser coverage and documented the membership follow-up after invoice refund recovery. Browser tests and typecheck have not run.
- 2026-12-17: Added popups for token refunds, membership invoice refunds, and period-end membership cancellation. Membership requests now reject a changed confirmation target without changing payment policy. Added browser and server coverage; tests and typecheck have not run.
- 2026-12-17: Moved open-Checkout cancellation to the shared popup. Updated the existing browser test to cover decline, Escape, and one expiration request on accept for each Checkout mode. The server flow is unchanged. The browser test and typecheck have not run.
- 2026-12-17: Inventoried member and admin payment actions, recorded which need a popup and why, and picked open-Checkout cancellation as the first change. No payment code changed and no tests ran.
- 2026-12-11: Ticket created.
