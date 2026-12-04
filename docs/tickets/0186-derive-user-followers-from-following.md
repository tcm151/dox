# Ticket 0186: Derive User Followers From Following

## Status
- State: Planned
- Priority: Medium
- Next: Verify computed reverse-reference behavior and design an upgrade that preserves existing follows.

## Goal
Replace the manually maintained followers array with a computed reverse relationship from user following records while preserving engagement behavior.

## Requirements
- [ ] Follower lists and counts are derived from the canonical following relationship.
- [ ] Upgrading existing installations preserves established follow relationships without silently dropping inconsistent legacy data.
- [ ] Follow and unfollow APIs retain their authorization, block checks, and idempotent behavior.
- [ ] The current positive-vote effect of following remains unchanged; unfollowing does not introduce new vote changes.
- [ ] Focused tests cover follow, unfollow, repeated operations, upgrade reconciliation, and affected profile/feed consumers.

## Tasks
- [ ] Audit existing relationship writes and define reconciliation for mismatched legacy followers/following arrays.
- [ ] Implement and validate schema and migration changes in a disposable database, then stop for schema review.
- [ ] Remove redundant reverse-array writes and update dependent queries and contracts after schema approval.
- [ ] Add upgrade and engagement regression tests.

## Notes
- This is a separate migration, not part of the small TODO cleanup patch.
- Preserve existing user-visible follow and vote behavior rather than redesigning engagement.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/
- server/api/user/[id]/follow.ts
- server/api/user/[id]/unfollow.ts
- server/utils/repos/UserManager.ts
- shared/types/index.ts

## Progress Log
- 2026-12-04: Ticket created.
