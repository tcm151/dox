# Ticket 0174: `Add Find and Replace to the Markdown Editor`

## Status
- State: Completed
- Priority: `Medium`
- Next: None

## Goal
Add find-and-replace tools to the Markdown editor so users can locate and update text in longer drafts without leaving the editor.

## Requirements
- [x] Users can search the current Markdown content and see the current match and total match count, including when there are no matches.
- [x] Users can move between matches, replace the current match, and replace all matches. The selected match scrolls into view in inline and fullscreen editing, including after replacement and across soft-wrapped lines.
- [x] The active match stays visibly highlighted while keyboard focus is on a Find and Replace control.
- [x] Search and replacement update the editor model without changing unrelated text or losing the current editing context.
- [x] The controls are accessible by keyboard and have clear accessible labels.

## Tasks
- [x] Design a compact find-and-replace interface that fits the existing editor toolbar.
- [x] Implement search, match navigation, single replacement, and replace-all behavior.
- [x] Add focused browser coverage for matches, no-match results, replacement behavior, and keyboard access.
- [x] Run the editor browser coverage and typecheck.

## Notes
- The Markdown editor is a native textarea with a formatting toolbar and a bound content model; keep existing editing behavior intact.
- `useFindReplace` owns Find state, keyboard actions, selection, and highlight placement. The editor supplies its DOM refs and renders the controls and highlight.
- Search is case-insensitive and treats the query and replacement as plain text. Ctrl+F or Command+F opens the panel when focus is in the editor; Escape closes it. Enter and Shift+Enter in the Find field cycle through matches without moving focus or changing the draft.

## Relevant Files
- app/components/form/MarkdownEditor.vue
- app/utils/findReplace.ts
- app/utils/textareaOffsets.ts
- tests/parallel/editing.browser.test.ts
- tests/parallel/editor-post.browser.test.ts

## Progress Log
- 2026-12-21: [Pipeline run 56](https://github.com/tcm151/dox/actions/runs/50525321872/job/155899561346) passed on `ad471ca8`, including `8bb3b87a`. Typechecks and enabled browser cases passed for CRLF replacement and save, inline and fullscreen scrolling, wrapped matches, highlighting, and keyboard controls.
- 2026-12-18: CI typechecks and build passed; `yarn test` failed on the CRLF post Save timeout. Updated wrapped-match scrolling and the CRLF save test in `8bb3b87a`; CI is pending for both.
- 2026-12-17: Moved Find state, keyboard actions, and highlight placement into `useFindReplace`. Shared the textarea offset helpers with formatting so the toolbar acts on the found selection in a CRLF draft. Expanded browser coverage; execution is pending.
- 2026-12-17: Aligned Find selection and highlight offsets with the textarea for saved drafts with Windows line endings, without rewriting those line endings on replacement. Added coverage for both preservation and scrolling the highlight into view; execution is pending.
- 2026-12-17: Restored the active match highlight without taking keyboard focus from Find and Replace. Added coverage for navigation, replacement, and a match that spans soft-wrapped lines; execution is pending.
- 2026-12-17: Kept focus on the active control during match navigation and made inline Find scroll the page when the match is outside the viewport. Added regressions for repeated Enter and a resized inline editor; execution is pending.
- 2026-12-17: Find, match navigation, and replacement now reveal the selected text in the textarea. Added a browser regression with matches separated by soft-wrapped content; execution is pending.
- 2026-12-17: Styled Find and Replace like the advanced search filters and kept it at the top while the fullscreen source scrolls. Extended the Escape regression to cover scrolling; browser verification and typecheck are pending.
- 2026-12-17: The source review fixed focus after replacing the last match and kept Enter available for input method composition. Added browser checks for both, plus Escape closing Find before fullscreen. Browser verification and typecheck are still pending.
- 2026-12-17: Added find and replace to the shared Markdown toolbar and centered the fullscreen writing area at the shared content width with soft wrapping. Added browser coverage; browser and typecheck verification are pending.
- 2026-12-03: Ticket created.
