# Ticket 0268: Fix Comment Reference Deletion Failures

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Make content deletion predictable without orphaning discussions. Fix the cause of reference-rejected deletes rather than weakening the database constraint to make tests pass.

## Requirements
- [x] With comments present, deletion follows the documented behavior for each affected content type: retain the discussion or reject the operation without partial changes.
- [x] Content without retained comments can be deleted, and no comments or replies point to hard-deleted targets.
- [x] Tests clean up dependent comments before their targets when necessary and report unexpected failures.

## Tasks
- [x] Identify the cause of the originally reported reference failures and distinguish it from the gallery deletion and account-wipe defects.
- [x] Verify the documented deletion behavior for posts, links, galleries, recordings, and nested comments.
- [x] Guard gallery deletion against remaining comments and redact commented recordings during account wipe without changing reference constraints.
- [x] Add focused coverage for retained discussions, allowed hard deletion, and the identified application paths.

## Notes
- Ticket 0074 established comment-context references and database protection against orphaned discussions.
- The comment context reference rejects deletion of posts, links, galleries, and recordings with comments. Post and link deletion and direct recording removal check for discussions before hard deletion.
- The original failures came from a result-field mismatch in `CommentManager.create`: the query returned `comment` while the caller read `commentId`, so the created ID was not returned to callers. Commit `be248193` aligned the field names.
- Gallery deletion now returns `409` if comments remain. Account wipe redacts commented recordings and preserves their discussions. These fixes address separate deletion paths and do not weaken the reference constraint.

## Relevant Files
- docs/API.md
- server/assets/schema.surql
- server/utils/repos/AccountManager.ts
- server/utils/repos/CommentManager.ts
- server/utils/repos/GalleryManager.ts
- server/utils/repos/LinkManager.ts
- server/utils/repos/PostManager.ts
- server/utils/repos/RecordingManager.ts
- tests/parallel/account.server.test.ts
- tests/parallel/galleries.server.test.ts
- tests/parallel/posts.server.test.ts
- tests/sequential/10-media.server.test.ts

## Progress Log
- 2026-12-22: The maintainer confirmed the comment creation result mismatch caused the original failures. Verified the fix in `be248193` and closed the ticket based on the reported full suite pass.
- 2026-12-22: The maintainer reported a full suite pass on another machine after restoring the edited metadata badge. The covered deletion, discussion preservation, and cleanup paths passed. The original reference-rejection report did not name the failing tests, so its attribution remains open.
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the parallel gallery deletion and account-wipe regressions. Gallery deletion with comments returned `409` without dropping the discussion, deletion after removing nested comments succeeded, and account wipe preserved commented recordings. No deletion or fixture cleanup failure recurred in this run; the original failure attribution is still open.
- 2026-12-21: Pipeline run 60 stopped after the sequential server phase on `a7e5520c`. It did not reach the parallel gallery deletion or account wipe regressions.
- 2026-12-21: Added the gallery deletion guard and account-wipe preservation for commented recordings. Added regression cases; tests not run.
- 2026-12-21: Traced the comment reference constraint and identified two unchecked hard-delete paths. Runtime reproduction and fixture failure classification are still open.
- 2026-12-21: Ticket created.
