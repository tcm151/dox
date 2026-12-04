# Ticket 0184: Recover From Over-Limit Thread Image Selections

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define how the media picker removes individual pending files and shows remaining thread capacity.

## Goal
Let thread authors recover from selecting more images than the configured attachment limit without canceling and reselecting the entire batch.

## Requirements
- [ ] The thread image picker communicates the remaining attachment capacity when files are selected.
- [ ] Authors can remove individual pending files from an over-limit selection and upload the remaining valid selection.
- [ ] The editor does not upload a selection that exceeds the limit after accounting for images already uploaded.
- [ ] Existing submit-time and server-side attachment-limit enforcement remains in place.
- [ ] Focused tests cover trimming an over-limit selection and rejecting an untrimmed selection.

## Tasks
- [ ] Extend the media picker to remove individual pending files while preserving other selected files.
- [ ] Pass the thread editor's remaining attachment capacity to the picker and provide clear limit feedback.
- [ ] Keep upload, submit, and server validation consistent with the configured limit.
- [ ] Add focused browser and server coverage for the selection and enforcement behavior.

## Notes
- Ticket 0160 added configurable limits and editor/server enforcement. This ticket covers recovery from an over-limit pending selection.
- The current picker can navigate selected files but cannot remove one file from the pending batch.

## Relevant Files
- app/pages/editor/thread.vue
- app/components/system/MediaUploader.vue
- app/utils/media.ts
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-04: Ticket created.
