# Ticket 0239: `Display Inline Image Alt Text in Posts`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make descriptive text for images embedded in post content visible to readers alongside the rendered images. Preserve the images' alternative text semantics and surrounding Markdown behavior.

## Requirements
- [x] A Markdown image with non-empty alt text in a post displays that text visibly inline with its image, rather than only in the image's `alt` attribute.
- [x] The rendered image retains its alt attribute, and omitted or empty alt text does not produce a visible placeholder.
- [x] Multiple embedded images display their own descriptions in the correct association without breaking image sizing, links, sanitization, or non-image Markdown.
- [x] Copying an uploaded image in the post editor includes its saved description as Markdown alt text so pasting preserves it.
- [x] Unit and browser tests cover populated, empty, and multiple image descriptions, plus copying and pasting uploaded image descriptions.
- [x] Each selected image requires its own upload action, preserving its description while other selected files remain pending.

## Tasks
- [x] Define the inline description placement and accessible markup for rendered post images.
- [x] Update the Markdown rendering and styling path used by post content to display non-empty image alt text.
- [x] Copy uploaded image descriptions into Markdown alt text and display captions in the post editor preview.
- [x] Add focused unit and browser regression coverage for image descriptions, copied Markdown, and preserved Markdown behavior.
- [x] Add per-image upload actions and regression coverage that verifies separate descriptions for multiple selected files.

## Notes
- Image descriptions are included in Markdown alt text when an uploaded image is copied from the editor; post content uses that alt text for the visible caption.
- Post detail and editor previews show non-empty alt text below each image while retaining the image's alt attribute.
- Multi-file selection remains supported; each selected file is uploaded individually after its own description is reviewed.
- Ticket 0160 covers thread attachment tiling and limits; this ticket concerns Markdown images embedded in post bodies.

## Relevant Files
- app/components/system/MediaUploader.vue
- app/utils/markdown.ts
- app/components/text/Markdown.vue
- app/assets/scss/_defaults.scss
- app/pages/post/[id].vue
- app/pages/editor/thread.vue
- app/pages/editor/post.vue
- app/pages/editor/components/UploadedImages.vue
- app/utils/media.ts
- tests/unit/markdown.unit.test.ts
- tests/parallel/post-content.browser.test.ts
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/editor-thread.browser.test.ts

## Progress Log
- 2026-12-16: Added per-image upload actions with separate descriptions; focused editor-thread browser tests pass.
- 2026-12-16: Reopened to add per-image upload actions so descriptions can be set before each image uploads.
- 2026-12-16: Included uploaded image descriptions in copied Markdown alt text and verified paste, editor preview, and post detail rendering.
- 2026-12-16: Started the next reviewed slice; confirming visible image-description placement before implementation.
- 2026-12-14: Ticket created.
