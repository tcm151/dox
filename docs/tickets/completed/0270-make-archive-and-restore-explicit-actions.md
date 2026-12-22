# Ticket 0270: Make Archive and Restore Explicit Actions

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Give administrators distinct archive and restore actions so a repeated request cannot undo its intended state.

## Requirements
- [x] Archive requests set supported content to archived, and restore requests return it to active. Repeating either request does not reverse its effect.
- [x] Existing authorization and restrictions on invalid state transitions remain intact.
- [x] Content controls call the intended action and show feedback for the resulting state.

## Tasks
- [x] Confirm affected content types, roles, state transitions, and compatibility needs for current callers.
- [x] Add explicit archive and restore workflows and update the corresponding UI callers and API inventory.
- [x] Cover repeated requests, rejected transitions, and the existing authorization boundaries.

## Notes
- Posts, links, threads, galleries, and recordings expose separate admin-only archive and restore routes. Targets outside the active and archived states are rejected with `409`. The product archive route is separate and out of scope.
- The old archive toggle is not retained for compatibility. Clients that previously toggled archived content back to active must call the new Restore route.

## Relevant Files
- app/components/system/ExtraOptions.vue
- app/pages/gallery/[id].vue
- app/pages/link/[id].vue
- app/pages/post/[id].vue
- app/pages/recording/[id].vue
- app/pages/thread/[id].vue
- docs/API.md
- server/utils/repos/ContentManager.ts
- tests/parallel/posts.server.test.ts
- tests/parallel/editing.browser.test.ts
- tests/sequential/10-media.server.test.ts
- tests/sequential/19-threads.server.test.ts

## Progress Log
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the API archive/restore regressions and the post browser case that checks both menu actions and the resulting state. The separate comment-editing metadata failure in the same spec did not affect this case. Closed.
- 2026-12-21: Pipeline run 60 reached the sequential media and thread checks on `a7e5520c`. The only reported failure was the post-alert fixture; the run did not reach the parallel post API or browser archive/restore checks.
- 2026-12-21: Split archive and restore for all five content types and updated the menu, route inventory, and regression cases. Tests not run.
- 2026-12-21: Mapped the five archive routes, shared menu, page handlers, and toggle tests. External-client compatibility remains open.
- 2026-12-21: Ticket created.
