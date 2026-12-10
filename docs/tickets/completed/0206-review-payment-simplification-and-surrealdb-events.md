# Ticket 0206: Review Payment Simplification and SurrealDB Event Opportunities

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Review payment-model simplifications and determine where SurrealDB `DEFINE EVENT` is useful compared with database functions, views, fields, and explicit manager transactions. Document specific recommendations and tradeoffs without changing payment behavior in this ticket.

## Requirements
- [x] Inventory active `DEFINE EVENT` declarations, their migration history, corresponding application workflows, and existing behavioral test coverage.
- [x] Assess whether events can simplify payment audit or derived-data work without hiding provider I/O, wallet mutations, authorization, idempotency, or multi-step operation workflows.
- [x] Compare the previously identified payment candidates: shared adjustment/debit invariants, a stored token-amount snapshot, a payment-operation read view, the provider/domain boundary, and `paymentAdjustment` kind/target/state constraints.
- [x] For the event candidate examined, document its trigger condition, authoritative inputs and actor, idempotency, transaction and failure behavior, recursion/cascades, ordering, concurrency, and migration implications; probe uncertain behavior against the installed SurrealDB runtime.
- [x] Record prioritized implement/defer/reject recommendations in this ticket.
- [x] Create separate follow-up tickets for approved implementation work and follow the schema-first review gate for persisted-schema changes.

## Tasks
- [x] Audit current schema events and migration history.
  - [x] Trace `ensureTopics` across post, link, thread, recording, and gallery creation, and assess whether keeping the table-local events or sharing their repeated body is clearest.
  - [x] Trace report-history and moderation-request audit events, including their assumptions about append-only arrays and one logged entry per update.
  - [x] Check historical `updateTopics` and `removeBlank` migration events for replacement, removal, and final-schema consistency.
- [x] Compare `DEFINE EVENT`, explicit database functions, table views, schema constraints, and manager-owned transactions for the payment candidates in Requirements.
- [x] Evaluate whether payment state-transition audit records could be safely event-owned; keep provider calls and wallet or entitlement changes in their existing explicit workflows unless evidence supports a narrower, atomic invariant.
- [x] Probe event behavior that affects the recommendation, including `$before`/`$after`, nested writes, and rollback on event failure; add focused behavioral checks where needed.
- [x] Summarize findings, risks, and the recommended next tickets without implementing production schema or application changes.

## Notes
- Ticket 0205 owns the shared database-function extraction for payment adjustments. Compare event-triggered alternatives with that scope without duplicating or broadening its implementation.
- Existing schema events cover topic creation and moderation audit logging. Migration history also contains topic synchronization and cleanup events; distinguish current behavior from historical migration steps.
- Events are implicit write-triggered behavior. Prefer them only when the database should own a small, reliable invariant or audit side effect; do not use them to perform provider I/O or obscure payment orchestration.
- Any production event or function change must be validated against the installed embedded SurrealDB runtime and reviewed through the schema-first workflow before dependent callers are changed.

## Refactoring Options
1. Finish the focused database-function work in Ticket 0205.
recordCheckoutAdjustment and recordInvoiceAdjustment repeat event deduplication, operation updates, debit decisions, and audit writes. debitFullCredit also repeats wallet checks and debit handling. A function for one shared invariant—such as applying an adjustment debit exactly once—could reduce that duplication. Keep Checkout and invoice validation and side effects distinct, including pending-token cancellation versus invoice benefits; avoid a generic SQL wrapper. This matches Ticket 0205, which depends on Ticket 0200 settling first.

2. Evaluate `DEFINE EVENT` for narrow payment audit or derived-data invariants.
The current schema uses create-time `ensureTopics` events and update-time moderation audit events. Assess whether a payment event could own a local audit side effect, such as recording a meaningful operation-state transition, without duplicating manager-written history. Compare it with the explicit function and transaction boundaries; verify actor and evidence availability, exactly-once behavior, `$before`/`$after` assumptions, rollback and nested-write behavior, recursion, concurrency, and migration semantics. Do not move provider I/O, authorization, wallet debits or refunds, benefit application, or payment orchestration into an implicit event.

3. Consider recording the token amount on the operation.
Refund and adjustment workflows recalculate token amounts from Checkout items or invoice benefits in several places, including RefundManager and PaymentRecoveryManager. A stored snapshot could make the amount reserved or subject to debit explicit and consistent for recovery and audit. The tradeoff is a schema change and a need to define which operation kinds use the field; I would not duplicate owner, amount, or currency already available from the target.

4. Evaluate a payment-operation read view.
The recovery manager queries refunds and cancellations separately, then fetches linked refund status; membership history builds another invoice/benefit/refund projection in SubscriptionManager. A read-only operation summary view could normalize target, owner, amount, and status for these screens. Keep authorization and mutations in managers, and only pursue the view if it meaningfully replaces multiple projections. The existing discover view is relevant prior art; validate any payment view against the installed SurrealDB runtime.

5. Separate provider details from the domain contract if provider independence is a real near-term goal.
At the time of this review, PaymentService constructed Stripe directly and PaymentProviderConfig exposed Nitro configuration to shared code. Ticket 0208 has since moved provider selection and construction into a server-side factory, kept PaymentService dependent on the provider-neutral interface, and preserved Ticket 0204's installation lock and provider-issued resource IDs. Stripe remains the only supported provider.

6. Tighten the operation-kind/state contract before considering a larger model split.
paymentAdjustment combines three kinds, several target types, and shared status/reason/resolution fields; the current target constraint does not enforce which target is valid for each kind. Kind-to-target and kind-to-state constraints could prevent invalid records and clarify manager assumptions. I’d investigate those before splitting the table—separate tables could add joins and migration work without a proven benefit.

## Review Findings
- **Ticket 0205 is complete.** The shared event-evidence upsert and exactly-once debit/audit work were centralized; target-specific eligibility, token derivation, and pending-Checkout cancellation remain explicit. Its completion does not depend on Ticket 0200's deferred sandbox acceptance.
- **A narrow checkout status-history event is approved.** The initial review rejected a broad payment event because it could obscure workflow logic or duplicate manager-written history. A disposable fresh-schema and migration probe confirmed the specific checkout status trigger writes from `$before`/`$after`, follows the status change transaction, and replays safely. The approved trigger only records checkout status transitions; provider-event persistence, authorization, wallet debits/refunds, benefit application, and adjustment linking remain explicit.
- **Existing event patterns are small and have explicit callers.** `ensureTopics` is repeated across five content tables; its body is short, so a shared function would add indirection without a clear payoff. Moderation audit events create log records from appended history/approval/denial data. The current report workflows append one history entry per update, and tests verify moderation audit outcomes.
- **Embedded probe:** an update that grew an array by two entries caused a length-growth event using `array::last` to log only the final entry. A failing event side effect propagated and rolled back the source write. The first behavior is acceptable only while callers preserve the one-entry-per-update invariant.
- **Defer the token-amount field.** The amount is derived from stored Checkout items or an applied subscription benefit; benefit processing rejects mismatched existing details. Refund reservation history already records the amount. A new field would duplicate data without a demonstrated source-mutation problem.
- **Keep the read view conditional.** The recovery queue has separate refund and cancellation queries plus a linked-refund lookup, but member history has a different projection. Prototype a recovery-only view only if it removes this complexity rather than relocating it.
- **The provider-neutral boundary is complete in Ticket 0208.** A server-side factory owns Stripe construction and configuration, PaymentService accepts the provider-neutral interface, and workflow managers receive currency only where needed. Ticket 0204's installation lock and provider-issued IDs remain unchanged; a second provider was not added.
- **Prioritize kind/target/state integrity as the next schema-focused candidate.** Explore a correlated TypeScript union and database constraints for valid operation combinations. Validate the installed SurrealDB syntax and values in a schema-only phase before changing callers.

### Proposed Follow-up Order
1. Ticket 0205 is complete; its shared adjustment logic is centralized.
2. Ticket 0207 is complete; the adjustment kind/target/state constraints and correlated type contract are in place.
3. Do not create a recovery-queue read-view ticket now: the view would centralize the refund and cancellation projections without removing their target-specific logic.
4. Ticket 0208 is complete; provider-neutral contracts and the Stripe integration boundary are separated without adding a second provider.

Ticket 0211 implements the approved `PaymentEventManager` extraction and checkout status-history event. Do not broaden this into payment workflow triggers. The token-amount snapshot remains deferred unless new evidence changes its cost-benefit.

### Conditional Follow-up Review
- **Recovery read view: defer.** `PaymentRecoveryManager.listReviews` serves the admin recovery endpoint and combines two materially different projections: refund data from Checkout or invoice targets, and cancellation data from subscription targets plus linked-refund status. A schema view would relocate that target-specific SQL rather than simplify it; do not create a view ticket without another consumer or a concrete reduction in query work.
- **Provider-neutral domain boundary: complete in Ticket 0208.** Provider selection and Stripe configuration live in `PaymentProviderFactory`; `PaymentService` accepts an injected provider-neutral contract, and shared payment types and workflow managers no longer receive Nitro configuration or Stripe credentials. Ticket 0204's lock and resource-ID invariants remain; no second provider was added.

## Relevant Files
- docs/SurrealDB.md
- docs/Architecture.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- docs/tickets/completed/0205-reduce-repeated-payment-adjustment-logic.md
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/payments.ts
- server/utils/payments/PaymentAdjustmentManager.ts
- server/utils/payments/PaymentRecoveryManager.ts
- server/utils/payments/RefundManager.ts
- server/utils/payments/PaymentAdjustmentService.ts
- tests/

## Progress Log
- 2026-12-10: Applied three behavior-preserving cleanup recommendations: reuse validated token offers for checkout totals, simplify the identical recovery currency projection, and remove an unused provider-ID binding while retaining configuration validation. Payment unit tests (94/94) and typecheck pass.
- 2026-12-10: Completed Ticket 0211 after the schema-first review; implemented the narrow checkout status-history event and event-manager extraction while keeping transaction-coupled writes in their owning managers.
- 2026-12-09: Updated the provider-boundary recommendations and relevant paths after Ticket 0208 completed.
- 2026-12-09: Completed the review outcomes and linked follow-up work. Tickets 0205 and 0207 have completed their reviewed implementation scopes; Ticket 0208 remains Planned and unblocked. Ticket 0200's deferred sandbox acceptance does not change these recommendations.
- 2026-12-09: Created the approved follow-ups in Tickets 0207 and 0208 and completed the recommendations; Ticket 0208 remains Planned behind Ticket 0207. Revisit only if Ticket 0200's pending sandbox validation changes the findings.
- 2026-12-09: Reviewed the conditional read-view and provider-boundary candidates; deferred the read view and created proposed Ticket 0208 behind Ticket 0207. Sandbox validation remains on hold until the schema scope is refined.
- 2026-12-09: Created Ticket 0207 for the prioritized kind/target/state integrity work with a schema-first review gate and cohesive domain-type contract; conditional recovery-view and provider-boundary follow-ups remain undecided.
- 2026-12-09: Reviewed the six options and probed embedded SurrealDB event behavior; proposed follow-up scopes are pending review.
- 2026-12-09: Ticket created.
