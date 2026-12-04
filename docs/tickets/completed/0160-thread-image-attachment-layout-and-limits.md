# Ticket 0160: Thread Image Attachment Layout and Limits

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Present thread image attachments in a compact, responsive tiled layout and let administrators configure a limit on new thread attachments.

## Requirements
- [x] Thread previews and detail pages show a responsive tiled image layout for one, two, or three attachments; when there are more than three, split the final tile to preview the fourth image beneath the remaining-count overlay.
- [x] Administrators can configure a validated maximum number of images per thread, and the editor and server reject additions above that limit.
- [x] Changing the limit does not remove or hide images already attached to existing threads.
- [x] Focused browser and server tests cover preview layouts, overflow, and attachment-limit enforcement.

## Tasks
- [x] Add a validated app setting for the per-thread image limit, including its default and administrator control.
- [x] Enforce the configured limit in the thread editor and server routes that accept thread images, without changing existing attachments.
- [x] Define responsive preview layouts for up to three unobscured images and a fourth image beneath the remaining-count overlay.
- [x] Integrate the image preview layout into thread previews and thread detail.
- [x] Add focused browser and server coverage for preview behavior and attachment-limit enforcement.

## Notes
- Ticket 0011 established thread image uploads and the existing display surfaces. This ticket changes presentation and new-attachment limits, not attachment storage or upload rules.
- The default attachment limit is 3, configurable from 1 to 10. The setting applies to new threads and does not alter existing attachments.
- The detail page and previews open attachments in the Ticket 0176 fullscreen viewer; the tiles show at most three images with an overflow count.

## Relevant Files
- app/pages/admin/settings.vue
- app/pages/editor/thread.vue
- app/components/system/previews/ThreadPreview.vue
- app/pages/thread/[id].vue
- app/components/visualizers/ImageSlideshow.vue
- app/components/visualizers/ThreadImages.vue
- shared/types/index.ts
- app/utils/settings.ts
- server/utils/SettingsManager.ts
- server/api/thread/add.ts
- server/assets/schema.surql
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-04: Split the overflow tile to preview the fourth image beneath the remaining-count overlay.
- 2026-12-04: Validated the layout, limits, and fullscreen viewer with focused tests, the full suite, and a production build; completed the ticket.
- 2026-12-03: Implemented responsive tiles and configurable limits; validation is in progress.
- 2026-12-03: Split fullscreen viewer behavior into Ticket 0176; this ticket now covers attachment layout and limits.
- 2026-11-30: Ticket created.
