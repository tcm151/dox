# Ticket 0081: Inline Edit Markdown Preview

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Let authors inspect rendered Markdown while editing an existing post or thread on its detail page, without saving their changes first.

## Requirements
- [x] Inline post and thread editing can switch between the editable source and a rendered preview of the current unsaved content.
- [x] Switching modes does not save, discard, or otherwise mutate the content being edited.
- [x] Existing save and cancel behavior remains intact, and preview controls are keyboard accessible.

## Tasks
- [x] Reuse the existing Markdown renderer in the post and thread detail edit flows.
- [x] Enable the shared editor's preview toggle on both detail pages.
- [x] Verify preview updates, save/cancel behavior, and keyboard access for both content types.

## Notes
- Build on the isolated edit buffers from Ticket 0114 so toggling and cancelling do not mutate displayed persisted content.
- This covers inline editing on detail pages, not the editor routes whose preview behavior is tracked in completed Ticket 0011.
- Side-by-side preview in the post/thread editor routes is tracked separately in Ticket 0091.
- Fullscreen scroll transfer uses the rendered height at the time of the switch; images that load later can shift the relative position.

## Relevant Files
- app/pages/post/[id].vue
- app/pages/thread/[id].vue
- app/components/form/MarkdownEditor.vue
- app/components/text/Markdown.vue
- tests/parallel/editing.browser.test.ts

## Progress Log
- 2026-12-21: [Pipeline run 56](https://github.com/tcm151/dox/actions/runs/50525321872/job/155899561346) passed on `ad471ca8`, including `8bb3b87a`. The enabled inline post and thread browser cases covered keyboard preview, unsaved edits, cancel, and successful save after a rejected attempt. The post Save regression also passed.
- 2026-12-18: Post and thread preview, keyboard, save, and cancel checks passed in CI. The later post Save button change still needs CI.
- 2026-12-17: Grouped Preview with the fullscreen control on the right and moved the scrollbars to the viewport edge while retaining centered text. Fullscreen source and preview preserve relative scroll position when switching. Updated the editing regressions; browser and typecheck verification are pending.
- 2026-12-17: Kept inline page margins out of the fullscreen overlay and aligned the source and preview columns. Extended the post and thread regressions to check the viewport edges and the shared column bounds.
- 2026-12-17: Added a keyboard-accessible preview of unsaved post and thread edits without changing their save and cancel paths. Extended both editing browser cases; browser and typecheck verification are pending.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-17: Added the unsaved-edit isolation prerequisite; inline preview remains planned.
- 2026-11-09: Ticket created.