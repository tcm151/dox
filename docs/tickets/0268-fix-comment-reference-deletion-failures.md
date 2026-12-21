# Ticket 0268: Fix Comment Reference Deletion Failures

## Status
- State: In Progress
- Priority: High
- Next: Run the gallery deletion and account wipe regressions and classify any remaining fixture failures.

## Goal
Make content deletion predictable without orphaning discussions. Fix the cause of reference-rejected deletes rather than weakening the database constraint to make tests pass.

## Requirements
- [ ] With comments present, deletion follows the documented behavior for each affected content type: retain the discussion or reject the operation without partial changes.
- [ ] Content without retained comments can be deleted, and no comments or replies point to hard-deleted targets.
- [ ] Tests clean up dependent comments before their targets when necessary and report unexpected failures.

## Tasks
- [ ] Reproduce and classify failures in content and account deletion workflows and test cleanup.
- [ ] Verify the required deletion behavior for posts, links, galleries, recordings, and nested comments before changing it.
- [x] Guard gallery deletion against remaining comments and redact commented recordings during account wipe without changing reference constraints.
- [x] Add focused coverage for retained discussions, allowed hard deletion, and the identified application paths.

## Notes
- Ticket 0074 established comment-context references and database protection against orphaned discussions.
- Start with comment-related references. Do not expand this into a schema-wide reference audit unless the reproduction points to another relationship.
- The comment context reference rejects deletion of posts, links, galleries, and recordings with comments. Post and link deletion and direct recording removal check for discussions before hard deletion.
- Gallery deletion now rejects with a clear `409` if comments remain. Account wipe redacts commented recordings and preserves the discussion. The original test failures have not been attributed to these paths or to fixture cleanup.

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

## Progress Log
- 2026-12-21: [Pipeline run 60](https://github.com/tcm151/dox/actions/runs/50880372835/job/157050099956) stopped after the sequential server phase on `a7e5520c`. It did not reach the parallel gallery deletion or account wipe regressions.
- 2026-12-21: Added the gallery deletion guard and account-wipe preservation for commented recordings. Added regression cases; tests not run.
- 2026-12-21: Traced the comment reference constraint and identified two unchecked hard-delete paths. Runtime reproduction and fixture failure classification are still open.
- 2026-12-21: Ticket created.
