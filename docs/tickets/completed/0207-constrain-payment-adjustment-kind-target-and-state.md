# Ticket 0207: Constrain Payment Adjustment Kind, Target, and State

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Prevent invalid `paymentAdjustment` combinations from being persisted and keep the shared domain contract aligned with the valid workflows. Preserve a cohesive type shape with optional fields where appropriate instead of introducing near-duplicate projections.

## Requirements
- [x] Document the valid kind-to-target-to-state combinations from the payment managers, recovery flows, and focused tests, including any kind-specific optional-field rules.
- [x] Confirm existing persisted combinations remain valid or define an explicit, lossless migration strategy for any invalid historical records.
- [x] Enforce the approved combinations in the fresh schema and a versioned migration; validate both against the installed SurrealDB runtime.
- [x] After schema and migration review approval, align the shared `PaymentAdjustment` domain contract with the enforced combinations without multiplying types that differ by only a few fields.
- [x] Add focused coverage proving invalid combinations are rejected and supported workflow transitions remain valid, including distinct `canceled` and `failed` states.

## Tasks
- [x] Inventory creation and transition paths for each adjustment kind, target, state, and optional field; draft the allowed-combination matrix.
- [x] Add the schema constraints and matching migration only, then validate fresh-schema and upgrade behavior with disposable probes.
  - [x] Check existing records against the proposed constraints and verify the migration preserves valid records.
  - [x] Stop for explicit schema and migration review before changing types, callers, tests, or other dependent files.
- [x] After approval, align the shared domain type with the approved matrix, preferring optional fields and inline grouping where clear over near-duplicate projections.
- [x] Add focused regression tests for invalid combinations and valid target-specific transitions; run the applicable payment tests and typecheck.
- [x] Update SurrealDB guidance if the constraints establish a reusable schema convention.

## Notes
- Ticket 0200 owns application-initiated refunds and member-requested cancellations; Ticket 0198 owns uncorrelated provider-originated reversals and disputes.
- Ticket 0205 owns shared adjustment database-function work. Keep its target-specific workflow boundaries intact while deriving this ticket's allowed-combination matrix.
- Treat kind, target, state, and optional-field relationships as one domain contract; do not split the model into near-identical projections solely to express small field differences.
- Apply the schema-first review gate: the initial implementation phase is limited to schema and migration changes, followed by explicit review before dependent edits.

## Relevant Files
- docs/SurrealDB.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- docs/tickets/completed/0205-reduce-repeated-payment-adjustment-logic.md
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/payments.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- server/utils/payments/PaymentRecoveryManager.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/SubscriptionManager.ts
- tests/unit/payments.unit.test.ts
- scripts/surreal-explore.mjs

## Progress Log
- 2026-12-09: Completed the payment-adjustment kind/target/state contract and regression coverage. Ticket 0205 is complete; Ticket 0200's deferred sandbox acceptance is not required for this schema and type scope.
- 2026-12-09: Focused payment validation passes: `yarn.cmd test --file payments.unit.test.ts` (84/84), `yarn.cmd test --file stripe.server.test.ts` (41/41), and `yarn.cmd typecheck`. Invalid kind/target/state combinations and supported failed/canceled transitions are covered. Ticket 0205 remains in progress pending Ticket 0200's sandbox validation.
- 2026-12-09: Applied the approved adjustment assertions and aligned the shared status type. Added regression coverage for required debit evidence; `yarn.cmd typecheck` passed, while focused payment suites still report known unrelated baseline failures.
- 2026-12-09: Ticket created.
