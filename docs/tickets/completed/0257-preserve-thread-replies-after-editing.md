# Ticket 0257: Preserve Thread Replies After Editing

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Keep replies visible when an author edits a thread. Fix the `trim` and `split` errors that appeared after saving.

## Requirements
- [x] A successful edit shows the updated thread content and keeps existing replies and nested replies visible on the same page, without a reload or client rendering errors.
- [x] Reloading shows the saved edit and the same discussion; editing a thread does not delete or detach any replies.
- [x] A browser regression exercises the real edit request on a thread with direct and nested replies and checks the discussion before and after the save.

## Tasks
- [x] Extend the existing inline editing coverage with a thread that has direct and nested replies, and capture client errors during the save.
- [x] Fix the edit response or how the thread detail page applies it so the view keeps the loaded reply data when the edit succeeds.
- [x] Run the focused browser regression and typecheck.

## Notes
- `ThreadManager.edit` returns an updated database record with reply IDs; `ThreadManager.getDetails` assembles reply objects and ancestor context for the page. Saving now applies just the content and edit metadata to the loaded details without replacing the discussion or changing the API response shape.
- Ticket 0114 covers canceling and saving inline edits. The expanded browser case keeps its failed-save and cancel checks.

## Relevant Files
- app/pages/thread/[id].vue
- app/pages/thread/components/ThreadChain.vue
- server/api/thread/[id]/edit.ts
- server/utils/repos/ThreadManager.ts
- tests/parallel/editing.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-17: The user reported the full suite and typecheck passing. The editing regression checks the real save, direct and nested replies before and after reload, and the absence of the reported client errors.
- 2026-12-17: Marked the inline Save icon as decorative and made the editing test use the exact button name. Browser verification is pending.
- 2026-12-17: Saving an edit now keeps the loaded replies. Added a browser test that checks direct and nested replies before editing, after saving without a reload, and after a reload. The test has not run.
- 2026-12-17: Ticket created.
