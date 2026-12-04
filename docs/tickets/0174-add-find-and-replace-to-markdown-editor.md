# Ticket 0174: `Add Find and Replace to the Markdown Editor`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Design the find-and-replace controls for the Markdown editor.`

## Goal
Add find-and-replace tools to the Markdown editor so users can locate and update text in longer drafts without leaving the editor.

## Requirements
- [ ] Users can search the current Markdown content and see the current match and total match count, including when there are no matches.
- [ ] Users can move between matches, replace the current match, and replace all matches.
- [ ] Search and replacement update the editor model without changing unrelated text or losing the current editing context.
- [ ] The controls are accessible by keyboard and have clear accessible labels.

## Tasks
- [ ] Design a compact find-and-replace interface that fits the existing editor toolbar.
- [ ] Implement search, match navigation, single replacement, and replace-all behavior.
- [ ] Add focused browser coverage for matches, no-match results, replacement behavior, and keyboard access.

## Notes
- The Markdown editor is a native textarea with a formatting toolbar and a bound content model; keep existing editing behavior intact.

## Relevant Files
- app/components/form/MarkdownEditor.vue
- tests/parallel/editor.browser.test.ts

## Progress Log
- 2026-12-03: Ticket created.
