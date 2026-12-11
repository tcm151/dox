# Ticket 0215: Centralize Payment Recovery Resolution

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make `PaymentService` the orchestration point for local payment recovery, with refund and cancellation managers owning their operation-specific review projections and persistence. Preserve provider-independent operation recovery.

## Requirements
- [x] The admin resolution route delegates recovery orchestration through `PaymentService`.
- [x] `RefundManager` and `CancellationManager` expose operation-specific recovery projections; `PaymentService` aggregates the admin review list and resolves operation kinds.
- [x] Refund and cancellation outcomes, authorization, error status codes, and invoice-cancellation fallback behavior remain unchanged.
- [x] Recovery does not require provider construction or new-sales capabilities; no schema or provider changes are introduced.
- [x] Focused payment tests, typecheck, and standup pass.

## Tasks
- [x] Trace the recovery route, manager, refund/cancellation persistence methods, and existing tests.
- [x] Move outcome dispatch into a provider-independent `PaymentService` operation.
- [x] Update recovery routes to call `PaymentService` for listing and resolution; keep operation-specific queries in their owning managers.
- [x] Validate missing/unsupported operation handling, refund outcomes, and cancellation outcomes; update architecture guidance.

## Notes
- Ticket 0200 owns application-initiated refunds and cancellations; preserve its recovery policy.
- Ticket 0213 establishes `PaymentService` as the application-level payment orchestrator.
- Keep provider-originated adjustment review separate from local operation recovery.

## Relevant Files
- docs/Architecture.md
- docs/API.md
- server/api/admin/payments/operations/[id]/resolve.post.ts
- server/api/admin/payments/operations/index.get.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/CancellationManager.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-10: Moved admin recovery dispatch to provider-independent `PaymentService.resolveRecovery`, kept operation-kind lookup and review projections in `PaymentRecoveryManager`, and updated API/architecture guidance. Payment unit tests passed (94/94), admin recovery browser tests passed (10/10), and typecheck passed. The Stripe server file reported the unrelated deferred-token SurrealQL parse error; no provider operations or schema changes.
- 2026-12-10: Follow-up ownership refinement moved refund and cancellation projections into their managers and centralized recovery listing and dispatch in `PaymentService`; no standalone review manager remains.
- 2026-12-10: Ticket created.
