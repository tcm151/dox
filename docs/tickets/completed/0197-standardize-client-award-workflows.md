# Ticket 0197: Standardize Client Award Workflows

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Consolidate repeated client-side award interactions into a reusable app-level workflow. Preserve target-specific checks and keep server-side award rules authoritative.

## Requirements
- [x] Existing award controls use one shared app-level workflow for token affordability, confirmation, API requests, and common success/error feedback.
- [x] Target-specific eligibility rules and feedback remain intact; all award targets use one standard endpoint, with target-specific refresh behavior preserved.
- [x] The shared client workflow does not replace server-side authorization, duplicate-award, balance, recipient-cap, or token-transfer checks.
- [x] Tests cover cancellation, insufficient balance, successful awards, API failures, and target-specific behavior.

## Tasks
- [x] Add shared token-cost and award-affordability helpers in `shared/utils/tokens.ts`; reuse the cost helper in existing award controls.
- [x] Inventory existing award interactions and define a reusable app-level composable or utility contract.
- [x] Migrate existing user and content award controls to the shared workflow.
  - [x] Migrate content awards for posts, threads, links, recordings, galleries, and comments.
  - [x] Migrate user awards from `TargetOptions`.
- [x] Add focused coverage for the shared workflow and verify existing award behavior remains intact.

## Notes
- This ticket addresses client-side orchestration; Ticket 0106 consolidated compatible server-side award behavior while preserving user-award policy differences.
- Ticket 0201 owns capability settings that may disable award initiation; this ticket owns only the shared client interaction and does not define or enforce those settings.
- Ticket 0167 should use the shared client workflow when Feed awards are added.

## Relevant Files
- app/pages/link/[id].vue
- app/pages/recording/[id].vue
- app/pages/post/[id].vue
- app/pages/thread/[id].vue
- app/pages/gallery/[id].vue
- app/pages/post/components/CommentSection.vue
- app/components/system/ExtraOptions.vue
- app/components/system/TargetOptions.vue
- shared/utils/tokens.ts
- server/utils/EngagementManager.ts
- server/api/award/[table]/[id].post.ts
- tests/sequential/15-engagement.server.test.ts
- tests/sequential/21-engagement.browser.test.ts
- tests/parallel/award-workflow.browser.test.ts
- tests/parallel/galleries.browser.test.ts
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-09: Moved content award initiation into `ExtraOptions`, matching user awards in `TargetOptions`; both use the shared workflow and generic refresh events. Verified `yarn.cmd typecheck` and `yarn.cmd test --file award-workflow.browser.test.ts` (12/12).
- 2026-12-09: Completed the shared award workflow and standardized all targets on `POST /api/award/:table/:id`; `yarn.cmd typecheck`, `yarn.cmd test --sequential` (146/146), `yarn.cmd test --file filters.server.test.ts` (12/12), and `yarn.cmd test --file award-workflow.browser.test.ts` (12/12) passed.
- 2026-12-09: Reconciled progress with the existing shared token helper: existing award controls reuse its cost calculation, while most also use its affordability check (the thread award still lacks that check); `yarn test --file token-economy.unit.test.ts` passed (8/8). Shared confirmation, API, feedback, and refresh handling remains.
- 2026-12-09: Clarified that Ticket 0201 owns award availability settings while this ticket remains limited to the shared client award interaction.
- 2026-12-07: Ticket created.
