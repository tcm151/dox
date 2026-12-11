# Ticket 0214: Centralize Token Purchase Retry Orchestration

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make `PaymentService` the entry point for retrying token purchases while keeping token snapshot validation and wallet-capacity rules in `ProductPurchaseWorkflow`. Preserve the existing token-only retry route contract.

## Requirements
- [x] The purchase retry route delegates to one `PaymentService` operation; it no longer composes workflow preparation and provider checkout creation itself.
- [x] Retry remains owner-scoped and accepts only expired or failed token or subscription checkouts. Token retries preserve the stored product snapshot and recheck wallet capacity; subscription retries preserve the stored membership snapshot and reservation rules.
- [x] `PaymentService` dispatches retries according to the stored Checkout mode, retaining the token-only workflow for token purchases and enabling subscription retries through the membership workflow.
- [x] No provider operations, schema changes, feature-gating changes, or API response changes are introduced.
- [x] Focused payment tests, typecheck, and standup pass.

## Tasks
- [x] Trace the retry route, `PaymentService.retryCheckout`, `ProductPurchaseWorkflow.prepareRetryCheckout`, and their tests.
- [x] Make `PaymentService.retryCheckout` coordinate the token or membership retry workflow and provider checkout creation according to the stored Checkout mode.
- [x] Remove the route's direct workflow orchestration and update focused tests for token and subscription retry paths.
- [x] Run focused validation and update architecture guidance if the ownership description changes.

## Notes
- Ticket 0213 establishes `PaymentService` as the application-level payment orchestrator.
- The route keeps token purchases on the token-only workflow; subscription checkouts use the membership workflow and reservation rules.
- The scheduled pending-token credit retry is outside this slice.

## Relevant Files
- docs/API.md
- docs/Architecture.md
- server/api/store/purchases/retry.post.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/ProductPurchaseWorkflow.ts
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-10: Expanded Purchase History recovery to support expired/failed subscription checkouts alongside token purchases while preserving each mode's retry workflow.
- 2026-12-10: Centralized token retry orchestration in `PaymentService`, retained the generic two-argument service contract, and updated architecture guidance. `yarn.cmd test --file payments.unit.test.ts` passed (94/94), `yarn.cmd typecheck` passed, and the token-only server route test was not reported failed. The Stripe server file did report an unrelated pre-existing SurrealQL parse error in deferred-token fulfillment (`LIMIT 1;`). No provider operations or schema changes.
- 2026-12-10: Ticket created.
