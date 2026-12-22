# Ticket 0276: Prevent Crowded Editor Layouts

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Keep editor forms comfortable to use when optional fields and attachments are present. Start with the publication post editor and fix the shared layout where it causes the same problem on other editor pages.

## Requirements
- [x] In a publication post with a public excerpt, multiple images, and topics, both Markdown fields retain usable writing space. Labels, toolbars, attachment controls, and topics do not overlap or disappear as items are added or removed.
- [x] At representative phone and short desktop sizes, users can scroll to and operate every field and the Submit, Preview, Upload, and draft actions by pointer and keyboard. The page has no unintended horizontal scrolling; attachment strips may keep their own horizontal scroll.
- [x] Switching between editing and preview or entering and exiting fullscreen preserves the draft and existing focus and scroll behavior. Simpler post, thread, and gallery forms remain usable without adding unnecessary scrolling.

## Tasks
- [x] Identify how the shared editor frame, bounded Markdown editors, and attachment strip affect overflow in the populated form.
- [x] Give the shared editor frame a scrollable fields area that preserves writing space and keeps the header and actions outside the scrolling region. Let topic chips wrap within the available width.
- [x] Add a mobile browser regression for a populated publication post that preserves its text and preview choice when editing and previewing.
- [x] Add a browser regression for mobile keyboard access to the shared editor actions using a plain post.
- [x] Run both editor browser regressions.
- [x] Compare the populated and plain editor forms for unnecessary scrolling at phone, short desktop, and taller desktop sizes.

## Notes
- Ticket 0263 covers long reply-to titles and draft-list overflow. This ticket covers the space taken up by multiple visible controls, even with short text.
- Preserve the bounded fullscreen writing and preview behavior from Ticket 0034. Publishing rules, validation, and attachment limits do not change.

## Relevant Files
- app/pages/editor.vue
- app/pages/editor/post.vue
- app/pages/editor/thread.vue
- app/pages/editor/image.vue
- app/pages/editor/components/EditorFrame.vue
- app/pages/editor/components/UploadedImages.vue
- app/components/form/fields/TopicField.vue
- app/components/form/MarkdownEditor.vue
- tests/parallel/editor-common.browser.test.ts
- tests/parallel/editor-post.browser.test.ts

## Progress Log
- 2026-12-22: User confirmed the populated and plain editor layouts passed manual viewport checks, with acceptable scrolling and writing space at phone, short desktop, and taller desktop sizes.
- 2026-12-22: Pipeline run 71 on `a87b311a` passed the mobile keyboard, preview, fullscreen, and draft regressions. Writing space and scrolling in the populated and plain forms still need manual viewport checks.
- 2026-12-22: Kept keyboard, fullscreen, and preview workflows in the automated tests. Moved exact field heights, scroll positions, and desktop viewport comparisons to manual QA.
- 2026-12-22: Added a shared regression that checks plain post, thread, and gallery fields fit at 1440x960, then tabs from Topics through the visible actions at 390x700 and verifies keyboard Preview preserves the text. Browser execution remains pending.
- 2026-12-22: Confirmed in source that the bounded Markdown fields could shrink inside the fixed-height frame. Moved vertical scrolling into the frame's fields area, kept the header and footer outside it, and added a populated-editor regression. Browser execution and comparison with simpler forms remain pending.
- 2026-12-22: Ticket created.
