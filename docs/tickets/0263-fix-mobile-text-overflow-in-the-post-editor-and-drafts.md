# Ticket 0263: Fix Mobile Text Overflow in the Post Editor and Drafts

## Status
- State: Planned
- Priority: Medium
- Next: Reproduce both overflows at a 390 CSS-pixel viewport using long titles.

## Goal
Keep long reply-to titles in the post editor header and long draft titles on the Drafts page within the available width on small screens.

## Requirements
- [ ] At 390 and 400 CSS pixels, a long reply-to title fits within the post editor header without pushing content-tag controls off-screen or causing horizontal scrolling.
- [ ] At the same widths, a long draft title or fallback text fits within its draft row. Edit and Delete stay visible and usable without horizontal scrolling.
- [ ] Long unbroken strings fit as well as ordinary titles. Any wrapping or truncation affects display only, and the existing desktop layout and editor and draft actions still work.

## Tasks
- [ ] Reproduce the overflow with long post and draft titles and identify which header or row containers need to shrink or wrap.
- [ ] Apply the existing responsive and text truncation patterns to both surfaces.
- [ ] Add focused browser coverage with a populated Drafts list and a reply-to post. Verify the narrow layouts and check desktop behavior.

## Notes
- Ticket 0139 established 390 and 400 CSS pixels as responsive regression widths. This follow-up covers long text in populated views.

## Relevant Files
- app/pages/editor/post.vue
- app/pages/editor/components/EditorFrame.vue
- app/pages/editor/drafts.vue
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/drafts.browser.test.ts

## Progress Log
- 2026-12-18: Ticket created.
