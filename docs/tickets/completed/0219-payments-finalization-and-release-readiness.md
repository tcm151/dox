# Ticket 0219: Payments Finalization and Release Readiness

## Status
- State: `Completed`
- Priority: `High`
- Next: `None`

## Goal
Complete a bounded review of the payment feature and close the gaps required for the initial self-hosted Stripe release. Establish a clear, evidence-backed merge and release gate without silently expanding the initial scope to managed Connect or deferred operational tooling.

## Requirements
- [x] Every open, paused, planned, or deferred payment ticket is reviewed and explicitly classified as a release prerequisite or a follow-up with a recorded rationale; ticket states, next steps, and dependencies match that decision.
- [x] No unresolved release-blocking payment integrity issue remains; any exception is explicitly accepted by the user and tracked with a follow-up.
- [x] Core checkout, token accounting, membership lifecycle, refunds, cancellations, renewal failures, verified event recovery, and account deletion behavior are validated in the confirmed test environment.
- [x] Temporary 10-minute refund windows are restored to the approved 48 hours, and the development-only payment clock remains opt-in and does not alter production defaults.
- [x] The provider boundary is preserved: Stripe-specific behavior stays in the provider class, while PaymentService performs domain orchestration; API, Hosting, and Architecture documentation match the implemented behavior.
- [x] Fresh-schema setup, upgrade from the previous released schema, and migration replay are validated without losing payment records.
- [x] Final typecheck, full test suite, and production build results are recorded with exact commands; failures are fixed or explicitly accepted as non-blocking before release.
- [x] The release handoff records evidence, known follow-ups, and the merge recommendation; no live payment or provider operation is performed as part of validation.

## Tasks
- [x] Inventory payment tickets and define the initial self-hosted release scope.
  - [x] Confirm and record the release-scope classifications and rationale for Tickets 0194 and 0195; retain Ticket 0203 as a confirmed release blocker.
  - [x] Reconcile ticket states, next actions, dependencies, and related-ticket notes with the scope decision.
  - [x] Add Ticket 0220's user-requested cancellation for all open Checkouts as an initial self-hosted release prerequisite.
- [x] Record Ticket 0218's unreproduced incident as a user-accepted non-blocking exception with a recurrence follow-up; record Tickets 0165, 0200, 0217, and 0220 as completed.
- [x] Review payment implementation and documentation for authorization, idempotency, canonical state transitions, reservation handling, provider boundaries, and migration consistency.
- [x] Validate the required payment workflows in the confirmed sandbox/test environment and record outcomes without using live credentials or real payment data.
- [x] Restore and verify the production-safe refund windows and payment-clock defaults after temporary validation settings are no longer needed.
- [x] Run `yarn.cmd typecheck`, `yarn.cmd test`, and `yarn.cmd build`; record each result and resolve or explicitly disposition any failure.
- [x] Produce a final release-readiness summary listing completed evidence, accepted follow-ups, and whether the payment changes are ready to merge.

## Notes
- Tickets 0194 (managed-hosting Connect) and 0195 (deferred read-only reconciliation) are post-release follow-ups for the initial self-hosted release. Self-hosted communities configure their own Stripe credentials under Ticket 0223, and Ticket 0195 remains a noncanonical operational view.
- Ticket 0218 is paused as an accepted non-blocking exception: the original failure could not be reconstructed after repeated table wipes, the issue has not recurred, and all three historical TEST deliveries were reported HTTP 200. Its follow-up is to reopen diagnosis if a future acknowledged event leaves matching local payment state incomplete; no event was resent.
- The user confirmed Ticket 0203 is a release blocker and approved database-function checks inside the settings-write transaction. Its guard and acceptance evidence are complete; standalone capability assertions for new checkouts remain separate, while existing-checkout recovery remains available.
- Final local validation on 2026-12-11: `yarn.cmd typecheck:golar`, `yarn.cmd typecheck`, `yarn.cmd test`, and `yarn.cmd build` passed; the full suite reported 650/650 tests passed. Focused `yarn.cmd test --file stripe.server.test.ts` passed 52/52, `yarn.cmd test --file store-products.browser.test.ts` passed 12/12 including setup, and `yarn.cmd test --file developer-query-history.browser.test.ts` passed 10/10 including setup. The initial full run exposed two Stripe server tests that left `tokens.enabled` disabled after direct database updates, plus product-catalog assertions that no longer matched the UI. Test cleanup now restores settings, catalog rows use semantic links, and selectors match the current “Save” action. No dependency manifest changed, so dependency installation was not rerun.
- Ticket 0200 validation on 2026-12-11: `yarn.cmd test --file payments.unit.test.ts` passed 109/109; `yarn.cmd test --file stripe.server.test.ts` passed 51/51; `yarn.cmd typecheck` and `git diff --check` passed.
- Implementation and documentation review on 2026-12-11 found owner/admin authorization, atomic idempotent token and membership-benefit accounting, canonical lifecycle state, reservation handling, provider boundaries, and API/Hosting/Architecture guidance aligned. The wallet reset in the 2026.8.0 migration was explicitly approved in Ticket 0165. No new release-blocking defect was found; workflow validation and migration execution checks remain.
- Automated app validation on 2026-12-11: `yarn.cmd test --server` passed 477/477; `yarn.cmd test --sequential` passed 39/39 browser tests (162/162 total). A disposable upgrade from `v2026.7.1` and replay of `2026.7.2` preserved seeded legacy user/media data and post-upgrade completed Checkout/payment-event records. The prior tag has no payment tables; automated tests also started against the current fresh schema. No Stripe Dashboard/CLI operation or event replay was performed; these checks do not replace manual provider validation.
- Payment testing and provider operations must remain in test mode. Do not replay a Stripe event or perform a live payment operation without explicit user approval.

## Relevant Files
- app/components/lists/MembershipHistory.vue
- app/pages/store/products/index.vue
- app/pages/store/purchases.vue
- docs/API.md
- docs/Architecture.md
- docs/Hosting.md
- docs/Roadmap.md
- server/assets/migrations/
- server/assets/schema.surql
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- tests/parallel/stripe.server.test.ts
- tests/parallel/store-products.browser.test.ts
- tests/sequential/32-store-cart.browser.test.ts
- tests/sequential/33-store-purchases.browser.test.ts
- tests/sequential/35-store-memberships.browser.test.ts
- tests/unit/payments.unit.test.ts

## Progress Log
- 2026-12-14: Published `v2026.8.0` from commit `d01166ed008c329f7e1aeb40cfae7c6f6037ba40`. The [Pipeline run](https://github.com/tcm151/dox/actions/runs/49211619152) passed on `dev` for that exact commit, and the [Release run](https://github.com/tcm151/dox/actions/runs/49313380861) succeeded. The [GitHub Release](https://github.com/tcm151/dox/releases/tag/v2026.8.0) contains the Linux x64 archive and checksum sidecar; the sidecar lists `8de1f66d054a1c341dff7d91f106c27eb48b3d64c31551e0b8b2511371b24ac2`, matching GitHub's published archive digest. The archive was not independently downloaded and rehashed, and no production installation or demo was verified.
- 2026-12-14: `yarn.cmd test` passed 675/675. The final navigation assertion refinement passed `yarn.cmd test --file navigation.browser.test.ts` (26/26), and the Store Offers assertion passed `yarn.cmd test --file store-offers.browser.test.ts` (10/10), including setup. `node scripts/extract-release-notes.mjs 2026.8.0` and `git -c core.whitespace=cr-at-eol --no-pager diff --check` passed. No Pipeline run, tag, or publication has occurred; the candidate remains uncommitted.
- 2026-12-13: Final full-suite validation passed on Windows with `yarn.cmd test` (670/670). The release-note extractor passed with `node scripts/extract-release-notes.mjs 2026.8.0`, and `git diff --check` passed. This run includes the additional Stripe expiration-response coverage; no external provider operation was performed. The candidate remains uncommitted, with no Pipeline run, tag, or publication.
- 2026-12-12: Prepared the local 2026.8.0 changelog and disclosed the token-wallet/media-charge migration impact. On Windows with Node.js 26.13.1 and Yarn 1.22.22, `yarn.cmd install --frozen-lockfile`, `yarn.cmd typecheck:golar`, `yarn.cmd typecheck`, `yarn.cmd build`, and the final `yarn.cmd test` run (657/657) passed; `git diff --check` passed. The first full suite had one Login-popup browser assertion failure; the isolated navigation file passed (24/24 including setup), and the full rerun passed. The build completed with a Rollup annotation warning. Linux installer checks and Pipeline validation on the exact candidate commit remain pending; the worktree is uncommitted, and no tag or publication was performed.
- 2026-12-11: Completed the authorized Stripe Sandbox TEST workflows on isolated `http://localhost:8001`: a CA$5 token purchase produced the signed `v1.checkout.session.completed` event, `checkout.completed` and `tokens.credited` log entries, and a 1,280-token wallet; a CA$5/month Basic membership produced a paid invoice and 1,024-token stipend. Refunding that invoice and cancelling the membership left Purchase History showing the refunded invoice and cancelled membership, and restored the wallet to 1,280. Token-package sales were restored to disabled; seeded products remain active as requested. No live payment, event replay, Billing test-clock advancement, release tag, or production operation occurred. Final `yarn.cmd typecheck:golar`, `yarn.cmd typecheck`, focused tests, `yarn.cmd test` (650/650), and `yarn.cmd build` passed. Fixed parallel-test settings leakage and aligned catalog navigation and test selectors with the current UI. Merge recommendation: ready for normal review; deployment and publication remain separate.
- 2026-12-11: `yarn.cmd test --server` passed 477/477 and `yarn.cmd test --sequential` passed 39/39 browser tests (162/162 total). A disposable `v2026.7.1` upgrade and `2026.7.2` replay preserved seeded user/media data and post-upgrade Checkout/event records; fresh-schema tests passed. Manual Stripe TEST workflow validation remains pending explicit authorization and target confirmation; no external provider operation or event replay was performed. Next: obtain authorization and confirm the isolated deployment.
- 2026-12-11: Completed the payment implementation and documentation review. Authorization, idempotency, canonical state, reservations, provider boundaries, and migration consistency were checked; the approved token-wallet migration behavior is documented in Ticket 0165. No new release blocker was found. Next: validate required payment workflows in the confirmed test environment.
- 2026-12-11: User accepted Ticket 0218's unreproduced webhook incident as a non-blocking exception after repeated table wipes and no recurrence. All three historical TEST event deliveries were reported HTTP 200; response bodies were unavailable and no event was resent. Paused 0218 with a recurrence follow-up, removed it as a dependency, and reconciled the release checklist. Next: review payment implementation and documentation.
- 2026-12-11: Completed Ticket 0220 for owner-scoped cancellation of open payment and subscription Checkouts. Focused unit, Stripe server, sequential browser/server, and typecheck validation passed; Ticket 0218 remains the only listed prerequisite.
- 2026-12-11: Completed Ticket 0165's aggregate membership acceptance after Tickets 0198, 0200, and 0201 were complete. The declined and failed-authentication attempts produced no paid invoice, stipend, or membership; successful authentication and lifecycle evidence remains in Tickets 0198 and 0200. The open TEST Checkout was left untouched. Added Ticket 0220 as a release prerequisite for user-requested cancellation of all open payment and subscription Checkouts; implementation is next.
- 2026-12-11: Completed Ticket 0200 after confirming the prior refunded membership had one completed refund, a completed cancellation, and a subsequent successful checkout with no repeated refund. Removed its dependencies from 0165, 0194, and 0219; 0165's final membership acceptance is now next. No additional provider operation was performed for this verification.
- 2026-12-11: Verified Ticket 0200's post-48-hour cancellation on a separate clean Stripe TEST membership; Purchase History showed cancellation scheduled at period end, the invoice paid, benefits through Jan 11, and no token-balance change. Removed the app-clock override and restarted; restored both UI and server refund windows to 48 hours. Focused unit/server tests and typecheck passed. Next: verify cancellation recovery from the already-refunded membership without issuing another refund.
- 2026-12-11: Completed Ticket 0200's app-local overdue check with the development-only payment clock: the isolated test membership became overdue while its invoice remained paid and cancellation unscheduled. The override was removed and the app restarted; no refund, cancellation, or Stripe test-clock advancement occurred. Next: validate post-48-hour cancellation on a separate clean test subscription, then restore both refund windows.
- 2026-12-11: User classified Tickets 0194 and 0195 as post-release follow-ups for the initial self-hosted release: 0194 covers managed-hosting Connect, while 0195 is a deferred read-only reconciliation view. Reconciled their status and next actions; Ticket 0203 remains a completed release blocker. Next: validate Ticket 0200's app-local overdue and post-48-hour cancellation cases, then restore both refund windows. No provider operations were performed.
- 2026-12-11: Resolved the Store Cart browser-test timeout; the sequential suite passed 39/39. Completed Ticket 0203 after server acceptance passed 468/468, Admin Settings browser acceptance passed 18/18, and typecheck passed. No Stripe resources were accessed during automated validation.
- 2026-12-11: Ticket 0217 completed; account deletion and wipe now block unresolved payment activity and retain resolved evidence. Focused account server tests passed (29/29), and typecheck passed.
- 2026-12-11: Store Offers now disables membership checkout while the user has a pending, active, or overdue membership, or the membership status cannot be verified. Typecheck and the focused Store Offers browser test passed; the sequential suite completed 38/39 with a Store Cart settings-cleanup timeout. No Stripe resources were accessed.
- 2026-12-11: User confirmed Ticket 0203 is a release blocker; guard implementation and validation started.
- 2026-12-11: Ticket created.
