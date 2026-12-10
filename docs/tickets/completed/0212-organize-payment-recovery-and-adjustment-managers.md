# Ticket 0212: Organize Payment Recovery and Adjustment Managers

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Improve the organization of payment recovery and adjustment code without adding another manager or changing payment behavior. Keep distinct Checkout and invoice workflows explicit and co-located in their existing managers.

## Requirements
- [x] `PaymentRecoveryManager.listReviews` separates its refund and cancellation query/projection responsibilities into clear in-class steps while preserving the exact returned fields, ordering, and linked-refund status behavior.
- [x] `PaymentAdjustmentManager` remains the owner of its provider-adjustment review and target-specific transaction workflows; Checkout pending-token cancellation and invoice benefit logic remain separate.
- [x] No authorization, provider, wallet, membership, persistence, or API behavior changes; no provider operations are performed.
- [x] Focused payment server tests, typecheck, and ticket standup pass.

## Tasks
- [x] Review the current manager boundaries and related payment-ticket scope; retain the existing manager count.
- [x] Refactor `PaymentRecoveryManager.listReviews` into named private query and projection steps without changing behavior.
- [x] Keep `PaymentAdjustmentManager` target-specific workflows together and remove no required review, authorization, invoice, currency, or owner checks.
- [x] Run the focused payment server test, typecheck, and standup; record verified results.

## Notes
- Ticket 0200 owns application-initiated refunds/cancellations and remains paused only for sandbox acceptance; this refactor does not depend on that external validation.
- Tickets 0198, 0205, and 0207 define the provider-originated reversal, shared adjustment-function, and kind/target/state boundaries. Preserve those scopes.
- Do not add `PaymentAdjustmentReviewManager` or `PaymentHistoryManager`; do not compose SQL into caller-owned transactions.

## Relevant Files
- docs/Architecture.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- docs/tickets/completed/0198-membership-lifecycle-and-provider-originated-reversals.md
- docs/tickets/completed/0205-reduce-repeated-payment-adjustment-logic.md
- docs/tickets/completed/0207-constrain-payment-adjustment-kind-target-and-state.md
- server/utils/payments/PaymentRecoveryManager.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- tests/parallel/stripe.server.test.ts
- tests/unit/payments.unit.test.ts

## Progress Log
- 2026-12-10: Split recovery review listing into named query and projection helpers. Verified `yarn.cmd test --file stripe.server.test.ts` (41/41), `yarn.cmd typecheck`, `yarn.cmd standup`, and `git diff --check HEAD -- server/utils/payments/PaymentRecoveryManager.ts`. No provider operations were performed.
- 2026-12-10: Ticket created.
