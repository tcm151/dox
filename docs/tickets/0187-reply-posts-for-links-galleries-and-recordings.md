# Ticket 0187: Reply Posts For Links, Galleries, And Recordings

## Status
- State: Planned
- Priority: Medium
- Next: Define the reply-post contract and navigation for each supported discussion type.

## Goal
Allow full reply posts to target links, galleries, and recordings as well as posts, covering the comment-section-based content types.

## Requirements
- [ ] A reply post can reference a post, link, gallery, or recording without changing existing post-to-post replies.
- [ ] Editors and reply previews identify the target and navigate to its correct detail route.
- [ ] Ownership, visibility, deletion, moderation, and notification behavior is defined and enforced for each target type.
- [ ] Existing comment workflows remain separate from full reply posts.
- [ ] Focused tests cover publishing, validation, target navigation, notifications, and unavailable or restricted targets.

## Tasks
- [ ] Define target eligibility, reply metadata, notification recipients, and unavailable-target behavior.
- [ ] Extend the persisted reply reference and migration, validate with disposable probes, and stop for schema review.
- [ ] Update request contracts, publication workflows, editor entry points, and previews after schema approval.
- [ ] Add API and browser regression coverage across all supported reply targets.

## Notes
- The user requested links, galleries, and recordings, not only the link/gallery types in the existing schema TODO.
- This concerns full reply posts, not expanding the threaded-reply model or replacing comments.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/
- server/api/post/add.ts
- shared/types/index.ts
- shared/types/requests.ts
- shared/types/previews.ts
- app/pages/editor/post.vue
- app/components/system/previews/PostPreview.vue

## Progress Log
- 2026-12-04: Ticket created.
