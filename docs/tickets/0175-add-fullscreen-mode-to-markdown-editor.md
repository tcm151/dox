# Ticket 0175: `Add Fullscreen Mode to the Markdown Editor`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Implement the Markdown editor's existing Maximize toolbar action.`

## Goal
Let users expand the Markdown editor to fullscreen for longer writing sessions, then return to the original page layout without losing their work.

## Requirements
- [ ] The editor's Maximize action enters fullscreen mode and provides a clear way to restore the original layout.
- [ ] Entering and leaving fullscreen preserves the Markdown content, caret, and selection.
- [ ] Users can exit fullscreen with a visible control or Escape, and the behavior remains usable at narrow viewport sizes.
- [ ] Fullscreen controls are accessible by keyboard and have clear accessible labels.

## Tasks
- [ ] Implement fullscreen and restore behavior for the Markdown editor while retaining the existing toolbar and content model.
- [ ] Restore focus, caret/selection, and page scrolling when fullscreen mode closes.
- [ ] Add focused browser coverage for entering and exiting fullscreen, Escape handling, preserved editing state, and a narrow viewport.

## Notes
- The existing Maximize toolbar tool calls a placeholder action; complete that behavior without changing callers of the shared editor.

## Relevant Files
- app/components/form/MarkdownEditor.vue
- tests/parallel/editor.browser.test.ts

## Progress Log
- 2026-12-03: Ticket created.
