# Ticket 0269: Share Image Attachment Validation

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Reuse image attachment checks across drafts and publishing without making their eligibility rules identical.

## Requirements
- [x] Draft, post, thread, and gallery writes share the common checks for image category and availability.
- [x] Gallery publishing still requires the author's own eligible images; draft, post, and thread workflows preserve their existing reuse rules and rejection responses.
- [x] The shared eligibility check runs as a preflight. The existing schema constraints still apply to the write.

## Tasks
- [x] Compare the current ownership, reuse, linked-media, and unavailable-image behavior across the affected workflows.
- [x] Reuse the common checks while keeping workflow-specific eligibility and error handling explicit.
- [x] Cover owned images, eligible shared images, and rejected images in representative workflows.

## Notes
- Ticket 0052 established attachment ownership and refund boundaries. Refunds and media deletion are not part of this refactor.
- All four workflows preflight that an image exists, is active, and has no media link. Draft create/update and post/thread publish allow another user's image when it appears in an active gallery. Gallery publishing accepts only the caller's own images.
- Draft, post, and thread attachment failures return `403`. Gallery publishing distinguishes missing images (`404`) from ineligible images (`403`).
- The shared preflight and the write are separate. Ownership, image status, or gallery status can change between them; the write still enforces the existing image category and link constraints.

## Relevant Files
- docs/API.md
- server/utils/repos/DraftManager.ts
- server/utils/repos/GalleryManager.ts
- server/utils/repos/MediaManager.ts
- server/utils/repos/PostManager.ts
- server/utils/repos/ThreadManager.ts
- tests/parallel/drafts.server.test.ts
- tests/parallel/galleries.server.test.ts
- tests/parallel/media.server.test.ts

## Progress Log
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the sequential media checks and the parallel regressions for draft and publishing attachment eligibility, including gallery ownership and shared-image reuse. Closed.
- 2026-12-21: Pipeline run 60 reported no attachment failures in its sequential server phase on `a7e5520c`, but stopped on the post-alert fixture. The parallel draft and publication attachment regressions were not reached.
- 2026-12-21: Moved shared image validation into a media preflight and preserved gallery ownership, reuse rules, and rejection responses. Tests not run.
- 2026-12-21: Compared attachment rules across the four workflows and separated shared availability checks from ownership, reuse, and error handling. Source inspection only.
- 2026-12-21: Ticket created.
