# Ticket 0151: Shared Editor Drafts Tab

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define the content types and persisted fields supported by drafts.

## Goal
Move draft management out of the Post editor header into a dedicated Editor tab. Support saving, finding, and resuming drafts for multiple content types in their matching editors.

## Requirements
- [ ] Drafts are reachable from a dedicated Editor tab without opening the Post editor first.
- [ ] The draft list identifies each draft's content type and resumes it in the matching editor with its type-specific fields preserved.
- [ ] Create, update, and delete workflows work for at least two supported content types and are covered by focused tests.

## Tasks
- [ ] Define which editor content types are draftable and which fields or uploads must persist.
- [ ] Extend the draft contract, storage, and API workflows for the selected content types.
- [ ] Add a dedicated Editor Drafts tab with content-type-aware list, resume, update, and delete actions.
- [ ] Add focused tests for the supported draft types and their persistence behavior.

## Notes
- Draft management is currently launched from the Post editor and only supports post drafts.
- The current `Draft` contract includes title, content, tags, reply target, topics, and image references; confirm which fields apply to each additional type.

## Relevant Files
- app/pages/editor.vue
- app/pages/editor/post.vue
- app/pages/editor/components/Drafts.client.vue
- shared/types/index.ts
- server/assets/schema.surql
- server/api/profile/drafts/index.ts
- server/api/profile/drafts/add.ts
- server/api/profile/drafts/[id]/update.ts
- server/api/profile/drafts/[id]/delete.ts

## Progress Log
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-28: Ticket created.
