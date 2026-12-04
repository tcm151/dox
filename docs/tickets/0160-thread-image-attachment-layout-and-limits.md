# Ticket 0160: Thread Image Attachment Layout and Limits

## Status
- State: Planned
- Priority: High
- Next: Define the attachment-limit setting, default, and enforcement points.

## Goal
Present thread image attachments in a compact, responsive tiled layout and let administrators configure a limit on new thread attachments.

## Requirements
- [ ] Thread previews and detail pages show a responsive tiled image layout for one, two, or three attachments; when there are more than three, show the first three with an indicator for the remaining count.
- [ ] Administrators can configure a validated maximum number of images per thread, and the editor and server reject additions above that limit.
- [ ] Changing the limit does not remove or hide images already attached to existing threads.
- [ ] Focused browser and server tests cover preview layouts, overflow, and attachment-limit enforcement.

## Tasks
- [ ] Add a validated app setting for the per-thread image limit, including its default and administrator control.
- [ ] Enforce the configured limit in the thread editor and server routes that accept thread images, without changing existing attachments.
- [ ] Define responsive preview layouts for one, two, and three visible images and the remaining-count indicator.
- [ ] Integrate the image preview layout into thread previews and thread detail.
- [ ] Add focused browser and server coverage for preview behavior and attachment-limit enforcement.

## Notes
- Ticket 0011 established thread image uploads and the existing display surfaces. This ticket changes presentation and new-attachment limits, not attachment storage or upload rules.
- The default attachment limit remains to be decided; the setting applies to new thread attachments and must not retroactively alter existing threads.

## Relevant Files
- app/pages/admin/settings.vue
- app/pages/editor/thread.vue
- app/components/system/previews/ThreadPreview.vue
- app/pages/thread/[id].vue
- app/components/visualizers/ImageSlideshow.vue
- shared/types/index.ts
- app/utils/settings.ts
- server/utils/SettingsManager.ts
- server/api/thread/add.ts
- server/assets/schema.surql
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-03: Split fullscreen viewer behavior into Ticket 0176; this ticket now covers attachment layout and limits.
- 2026-11-30: Ticket created.
