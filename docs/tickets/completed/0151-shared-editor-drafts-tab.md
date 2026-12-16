# Ticket 0151: Shared Editor Drafts Tab

## Status
- State: `Completed`
- Priority: `High`
- Next: None

## Goal
Move draft management into a dedicated Editor tab and support saving, finding, and resuming drafts for Posts, Links, Threads, Galleries, and Recordings in their matching editors.

## Requirements
- [x] Drafts are reachable from a dedicated Editor tab without opening the Post editor first.
- [x] The draft list identifies each draft's content type and resumes it in the matching editor with its type-specific fields preserved.
- [x] Create, update, and delete workflows work for all five supported content types and are covered by focused tests.
- [x] Draft reads and media references enforce ownership, and audio cannot be deleted while referenced by a draft.

## Tasks
- [x] Define type-specific draft fields for Posts, Links, Threads, Galleries, and Recordings.
- [x] Extend draft contracts, storage, routes, and media-reference safeguards for all five types.
- [x] Add the Editor Drafts tab and shared `useDrafts(type)` controller for list, resume, save, update, and delete workflows.
- [x] Add focused server/browser tests and update API and architecture documentation.

## Notes
- Supported types are `post`, `link`, `thread`, `gallery`, and `recording`; each type persists only its own fields.
- `useDrafts(type)` centralizes loading, saving, and field mapping while editor pages retain their publishing validation and submission workflows.
- Drafts may be incomplete; Ctrl/Cmd+S uses the shared controller, image staging is isolated per editor, and a saved draft is removed only after successful publishing.
- Recording drafts restore their staged audio through an owner-scoped endpoint; referenced audio cannot be deleted until detached from the draft.

## Relevant Files
- app/utils/editorDrafts.ts
- app/pages/editor.vue
- app/pages/editor/drafts.vue
- app/pages/editor/post.vue
- app/pages/editor/link.vue
- app/pages/editor/thread.vue
- app/pages/editor/image.vue
- app/pages/editor/recording.vue
- shared/types/index.ts
- shared/types/requests.ts
- server/assets/schema.surql
- server/assets/migrations/2026.8.1.surql
- server/api/profile/drafts/index.ts
- server/api/profile/drafts/add.ts
- server/api/profile/drafts/[id]/index.ts
- server/api/profile/drafts/[id]/update.ts
- server/api/profile/drafts/[id]/delete.ts
- server/api/audio/[id]/index.ts
- server/utils/repos/DraftManager.ts
- server/utils/repos/MediaManager.ts
- server/utils/mediaCleanup.ts
- docs/API.md
- docs/Architecture.md
- tests/parallel/drafts.server.test.ts
- tests/parallel/drafts.browser.test.ts
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/editor-thread.browser.test.ts

## Progress Log
- 2026-12-16: Allowed incomplete drafts, centralized Ctrl/Cmd+S saving, isolated staged images by editor, removed saved drafts only after successful publishing, and added focused coverage.
- 2026-12-16: Completed shared drafts for all five editors, updated API and architecture documentation, and verified draft-specific server/browser tests. The full suite retains an unrelated search browser failure reproduced in isolation.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-28: Ticket created.
