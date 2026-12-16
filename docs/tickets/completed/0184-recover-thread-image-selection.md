# Ticket 0184: Recover From Over-Limit Thread Image Selections

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Let thread authors recover from selecting more images than the configured attachment limit without canceling and reselecting the entire batch.

## Requirements
- [x] The thread image picker communicates the remaining attachment capacity when files are selected.
- [x] Authors can remove individual pending files from an over-limit selection and upload the remaining valid selection.
- [x] The editor does not upload a selection that exceeds the limit after accounting for images already uploaded.
- [x] Existing submit-time and server-side attachment-limit enforcement remains in place.
- [x] Focused tests cover trimming an over-limit selection and rejecting an untrimmed selection.

## Tasks
- [x] Extend the media picker to remove individual pending files while preserving other selected files.
- [x] Pass the thread editor's remaining attachment capacity to the picker and provide clear limit feedback.
- [x] Keep upload, submit, and server validation consistent with the configured limit.
- [x] Add focused browser and server coverage for the selection and enforcement behavior.

## Notes
- Ticket 0160 added configurable limits and editor/server enforcement. This ticket covers recovery from an over-limit pending selection.
- The thread editor passes remaining capacity to the shared picker; existing editor and server limit validation remain in place.

## Relevant Files
- app/pages/editor/thread.vue
- app/components/system/MediaUploader.vue
- app/utils/media.ts
- tests/parallel/editor-thread.browser.test.ts
- tests/sequential/10-media.server.test.ts

## Progress Log
- 2026-12-16: Validated trimming, capacity feedback, and over-limit rejection; completed the ticket.
- 2026-12-16: Started the thread image selection recovery slice.
- 2026-12-04: Ticket created.
