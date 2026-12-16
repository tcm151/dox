# Ticket 0175: `Add Fullscreen Mode to the Markdown Editor`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Let users expand the Markdown editor to fullscreen for longer writing sessions, then return to the original page layout without losing their work.

## Requirements
- [x] The editor's Maximize action enters fullscreen mode and provides a clear way to restore the original layout.
- [x] Entering and leaving fullscreen preserves the Markdown content, caret, and selection.
- [x] Users can exit fullscreen with a visible control or Escape, and the behavior remains usable at narrow viewport sizes.
- [x] Fullscreen controls are accessible by keyboard and have clear accessible labels.
- [x] Fullscreen mode hides the visible field label while preserving the textarea's accessible name.
- [x] The editor animates between inline and fullscreen bounds while respecting reduced-motion preferences.
- [x] The fullscreen toolbar's restore button is right-aligned.
- [x] The fullscreen textarea does not show the default blue focus border or outline.

## Tasks
- [x] Implement fullscreen and restore behavior for the Markdown editor while retaining the existing toolbar and content model.
- [x] Restore focus, caret/selection, and page scrolling when fullscreen mode closes.
- [x] Animate the editor between its inline and fullscreen bounds.
- [x] Right-align the fullscreen restore button in the toolbar.
- [x] Remove the default blue focus border and outline from the fullscreen textarea.
- [x] Add focused browser coverage for entering and exiting fullscreen, Escape handling, preserved editing state, and a narrow viewport.

## Notes
- The existing Maximize toolbar tool calls a placeholder action; complete that behavior without changing callers of the shared editor.

## Relevant Files
- app/components/form/MarkdownEditor.vue
- tests/parallel/editor-post.browser.test.ts

## Progress Log
- 2026-12-15: Completed fullscreen behavior, including the right-aligned restore control; focused browser tests pass. Typecheck still reports unrelated errors in `ReportQueueItem.vue` and `data.ts`.
- 2026-12-15: Started implementing Teleport-backed fullscreen mode with focus, selection, scroll, and mobile visual-viewport handling.
- 2026-12-03: Ticket created.
