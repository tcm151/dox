# Ticket 0263: Fix Mobile Text Overflow in the Post Editor and Drafts

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Keep long reply-to titles in the post editor header and long draft titles on the Drafts page within the available width on small screens.

## Requirements
- [x] At 390 and 400 CSS pixels, a long reply-to title fits within the post editor header without pushing content-tag controls off-screen or causing horizontal scrolling.
- [x] At the same widths, a long draft title or fallback text fits within its draft row. Edit and Delete stay visible and usable without horizontal scrolling.
- [x] Long unbroken strings fit as well as ordinary titles. Any wrapping or truncation affects display only, and the existing desktop layout and editor and draft actions still work.

## Tasks
- [x] Identify which header or row containers need to shrink or wrap when post and draft titles are long.
- [x] Apply the existing responsive and text truncation patterns to both surfaces.
- [x] Check both overflow cases against the responsive templates.
- [x] Add browser coverage for long unbroken reply titles, draft titles, and fallback text, including use of the affected controls.
- [x] Verify both layouts and their controls in a browser with a populated Drafts list and a reply-to post.

## Notes
- Ticket 0139 established 390 and 400 CSS pixels as responsive regression widths. This follow-up covers long text in populated views.
- In the runnable checkout, use a reply-to post and a saved draft with long unbroken text. Compare each populated view at 390px, 400px, and desktop: check for horizontal scrolling and confirm the content-tag, Edit, and Delete controls remain reachable.

## Relevant Files
- app/pages/editor/post.vue
- app/pages/editor/components/EditorFrame.vue
- app/pages/editor/drafts.vue
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/drafts.browser.test.ts

## Progress Log
- 2026-12-22: User confirmed the remaining 400px and desktop checks passed for the reply header and populated draft rows, with acceptable overflow and control access.
- 2026-12-22: Pipeline run 71 on `a87b311a` passed the 390px browser regressions for long reply titles, content tags, and draft Edit/Delete. The 400px and desktop comparisons remain open.
- 2026-12-22: Kept the mobile content-tag and draft Edit/Delete workflows in the browser suite. The 400px and desktop comparisons remain manual checks.
- 2026-12-22: Added reply and draft browser regressions at 390px, 400px, and 1280px. The tests exercise content tagging and mobile draft Edit and Delete. Execution remains pending.
- 2026-12-22: Source review confirmed the reply header and draft summary can shrink, long titles use the shared ellipsis rule, and Drafts keeps its actions from shrinking. Actual fit and control access at 390px, 400px, and desktop remain unverified.
- 2026-12-18: Allowed reply and draft titles to shrink and kept draft actions visible. Checked the templates; viewport checks moved to manual QA.
- 2026-12-18: Ticket created.
