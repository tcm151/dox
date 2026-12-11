# Ticket 0219: Payments Finalization and Release Readiness

## Status
- State: `In Progress`
- Priority: `High`
- Next: `Resolve the remaining Store browser-test timeouts, complete Ticket 0203 acceptance, then classify Tickets 0194 and 0195.`

## Dependencies
- [0165](0165-recurring-community-memberships.md): Final end-to-end membership acceptance remains outstanding.
- [0200](0200-application-initiated-refunds-and-membership-cancellations.md): Refund and cancellation acceptance and restoration of both 48-hour windows remain outstanding.
- [0217](0217-protect-payment-integrity-during-account-deletion.md): Account deletion and wipe guards for payment records remain outstanding.
- [0218](0218-diagnose-and-recover-missed-stripe-payment-events.md): The confirmed missed-payment event's delivery and recovery outcome remain unresolved.
- [0203](0203-protect-payment-capabilities-with-outstanding-obligations.md): User confirmed the capability-disable guards are a release blocker and approved database-function checks in the settings-write transaction; implementation and validation remain outstanding.

## Goal
Complete a bounded review of the payment feature and close the gaps required for the initial self-hosted Stripe release. Establish a clear, evidence-backed merge and release gate without silently expanding the initial scope to managed Connect or deferred operational tooling.

## Requirements
- [ ] Every open, paused, planned, or deferred payment ticket is reviewed and explicitly classified as a release prerequisite or a follow-up with a recorded rationale; ticket states, next steps, and dependencies match that decision.
- [ ] No unresolved release-blocking payment integrity issue remains; any exception is explicitly accepted by the user and tracked with a follow-up.
- [ ] Core checkout, token accounting, membership lifecycle, refunds, cancellations, renewal failures, verified event recovery, and account deletion behavior are validated in the confirmed test environment.
- [ ] Temporary 10-minute refund windows are restored to the approved 48 hours, and the development-only payment clock remains opt-in and does not alter production defaults.
- [ ] The provider boundary is preserved: Stripe-specific behavior stays in the provider class, while PaymentService performs domain orchestration; API, Hosting, and Architecture documentation match the implemented behavior.
- [ ] Fresh-schema setup, upgrade from the previous released schema, and migration replay are validated without losing payment records.
- [ ] Final typecheck, full test suite, and production build results are recorded with exact commands; failures are fixed or explicitly accepted as non-blocking before release.
- [ ] The release handoff records evidence, known follow-ups, and the merge recommendation; no live payment or provider operation is performed as part of validation.

## Tasks
- [ ] Inventory payment tickets and define the initial self-hosted release scope.
  - [ ] Decide whether Tickets 0194, 0195, and 0203 are release blockers or post-release work, and record the rationale.
  - [ ] Reconcile ticket states, next actions, dependencies, and related-ticket notes with the scope decision.
- [ ] Complete the required prerequisites in Tickets 0165, 0200, 0217, and 0218, including their focused acceptance evidence.
- [ ] Review payment implementation and documentation for authorization, idempotency, canonical state transitions, reservation handling, provider boundaries, and migration consistency.
- [ ] Validate the required payment workflows in the confirmed sandbox/test environment and record outcomes without using live credentials or real payment data.
- [ ] Restore and verify the production-safe refund windows and payment-clock defaults after temporary validation settings are no longer needed.
- [ ] Run `yarn.cmd typecheck`, `yarn.cmd test`, and `yarn.cmd build`; record each result and resolve or explicitly disposition any failure.
- [ ] Produce a final release-readiness summary listing completed evidence, accepted follow-ups, and whether the payment changes are ready to merge.

## Notes
- Initial scope should distinguish self-hosted Stripe support from managed Connect (Ticket 0194) and the deferred read-only operational snapshot (Ticket 0195); those two tickets still need an explicit release-scope decision.
- The user confirmed Ticket 0203 is a release blocker and approved database-function checks inside the settings-write transaction; existing-checkout recovery remains available. Standalone preflight checks for new checkout creation remain a separate workflow.
- Current validation findings from 2026-12-11: `yarn.cmd typecheck` passed; `yarn.cmd test --unit` passed 182/182; `yarn.cmd test --server --keep-output` passed 462/462; `yarn.cmd test --file stripe.server.test.ts --keep-output` passed 51/51; and `yarn.cmd test --file store-offers.browser.test.ts` passed 2/2. The latest `yarn.cmd test --sequential` completed 38/39: membership coverage passed, while `tests/sequential/32-store-cart.browser.test.ts` timed out during cleanup while restoring app settings. Full `yarn.cmd test` and `yarn.cmd build` have not been run.
- Payment testing and provider operations must remain in test mode. Do not replay a Stripe event or perform a live payment operation without explicit user approval.

## Relevant Files
- app/components/lists/MembershipHistory.vue
- app/pages/store/purchases.vue
- docs/API.md
- docs/Architecture.md
- docs/Hosting.md
- docs/Roadmap.md
- server/assets/migrations/
- server/assets/schema.surql
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/0194-stripe-connect-managed-classicforum-hosting.md
- docs/tickets/backlog/0195-synchronize-stripe-transactions-and-subscriptions.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md
- docs/tickets/0203-protect-payment-capabilities-with-outstanding-obligations.md
- docs/tickets/0217-protect-payment-integrity-during-account-deletion.md
- docs/tickets/0218-diagnose-and-recover-missed-stripe-payment-events.md
- tests/parallel/stripe.server.test.ts
- tests/sequential/32-store-cart.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts
- tests/unit/payments.unit.test.ts

## Progress Log
- 2026-12-11: Store Offers now disables membership checkout while the user has a pending, active, or overdue membership, or the membership status cannot be verified. Typecheck and the focused Store Offers browser test passed; the sequential suite completed 38/39 with a Store Cart settings-cleanup timeout. No Stripe resources were accessed.
- 2026-12-11: User confirmed Ticket 0203 is a release blocker; guard implementation and validation started.
- 2026-12-11: Ticket created.
