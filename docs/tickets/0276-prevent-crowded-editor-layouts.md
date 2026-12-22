# Ticket 0276: Prevent Crowded Editor Layouts

## Status
- State: Planned
- Priority: Medium
- Next: Reproduce the crowding in a publication post with a membership tier, public excerpt, multiple image attachments, and topics. Identify which controls lose space and which container should scroll.

## Goal
Keep editor forms comfortable to use when optional fields and attachments are present. Start with the publication post editor and fix the shared layout where it causes the same problem on other editor pages.

## Requirements
- [ ] In a publication post with a public excerpt, multiple images, and topics, both Markdown fields retain usable writing space. Labels, toolbars, attachment controls, and topics do not overlap or disappear as items are added or removed.
- [ ] At representative phone and short desktop sizes, users can scroll to and operate every field and the Submit, Preview, Upload, and draft actions by pointer and keyboard. The page has no unintended horizontal scrolling; attachment strips may keep their own horizontal scroll.
- [ ] Switching between editing and preview or entering and exiting fullscreen preserves the draft and existing focus and scroll behavior. Simpler post, thread, and gallery forms remain usable without adding unnecessary scrolling.

## Tasks
- [ ] Reproduce the populated post at phone and short desktop dimensions and compare it with a plain post. Check the shared editor frame, bounded Markdown editors, and attachment strip before choosing where overflow should scroll.
- [ ] Adjust the layout so growing form sections do not collapse the writing fields. Reuse shared layout utilities and apply shared changes only where other editor pages need the same behavior.
- [ ] Add a focused browser regression for a populated publication post. Check a 390px-wide phone viewport, a 1280x720 desktop viewport, and a taller desktop viewport, including the equivalent plain post and representative thread and gallery editors.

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
- app/components/form/MarkdownEditor.vue
- tests/parallel/editor-post.browser.test.ts

## Progress Log
- 2026-12-22: Ticket created.
