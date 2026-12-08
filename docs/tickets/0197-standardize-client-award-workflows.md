# Ticket 0197: Standardize Client Award Workflows

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the shared client award flow contract from the existing award call sites.`

## Goal
Consolidate repeated client-side award interactions into a reusable app-level workflow. Preserve target-specific checks and keep server-side award rules authoritative.

## Requirements
- [ ] Existing award controls use one shared app-level workflow for token affordability, confirmation, API requests, and common success/error feedback.
- [ ] Target-specific eligibility checks, messages, endpoints, and post-award refresh behavior remain explicit and unchanged.
- [ ] The shared client workflow does not replace server-side authorization, duplicate-award, balance, recipient-cap, or token-transfer checks.
- [ ] Tests cover cancellation, insufficient balance, successful awards, API failures, and target-specific behavior.

## Tasks
- [ ] Inventory existing award interactions and define a reusable app-level composable or utility contract.
- [ ] Migrate existing user and content award controls to the shared workflow.
  - [ ] Migrate content awards for posts, threads, links, recordings, galleries, and comments.
  - [ ] Migrate user awards from `TargetOptions`.
- [ ] Add focused coverage for the shared workflow and verify existing award behavior remains intact.

## Notes
- This ticket addresses client-side orchestration; Ticket 0106 consolidated compatible server-side award behavior while preserving user-award policy differences.
- Ticket 0167 should use the shared client workflow when Feed awards are added.

## Relevant Files
- app/pages/link/[id].vue
- app/pages/recording/[id].vue
- app/pages/post/[id].vue
- app/pages/thread/[id].vue
- app/pages/gallery/[id].vue
- app/pages/post/components/CommentSection.vue
- app/components/system/TargetOptions.vue
- shared/utils/tokens.ts
- server/utils/ContentManager.ts
- server/api/user/[id]/award.ts
- tests/sequential/16-engagement.server.test.ts
- tests/sequential/22-engagement.browser.test.ts
- tests/parallel/galleries.browser.test.ts
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-07: Ticket created.
