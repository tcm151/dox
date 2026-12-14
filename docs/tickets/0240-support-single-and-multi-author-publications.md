# Ticket 0240: Support Single- and Multi-Author Publications

## Status
- State: Planned
- Priority: Medium
- Next: Define publication ownership and contributor permissions for single- and multi-author use.

## Goal
Add a publication identity that can be operated by one user or shared by multiple authors. Let long-form posts appear under a recognizable publication while preserving each author's byline.

## Requirements
- [ ] A user can create and operate a publication as its sole owner and author.
- [ ] A publication can authorize multiple user accounts to contribute posts.
- [ ] Posts published to a publication retain their individual author and display the publication identity.
- [ ] A public publication page presents its identity and published posts; existing personal posts and profiles continue to work.
- [ ] Server-side authorization prevents users from managing publications or publishing on their behalf without permission.

## Tasks
- [ ] Define the publication data model, ownership, author roles, and post relationship.
- [ ] Add persistence, APIs, and any required schema migration for publications and authorized authors.
- [ ] Add publication creation and management UI, including contributor management.
- [ ] Connect post creation and display to publications while preserving existing personal-post behavior.
- [ ] Add focused tests for ownership, multi-author publishing, authorization, and publication pages.

## Notes
- This foundation supports both a single-user-operated publication and a publication with multiple authors; it should not require separate product modes.
- Ticket 0037 covers free email subscriptions to creator/publication posts. Ticket 0241 covers paid post access.
- Ticket 0163 remains the separate workflow for admin-curated community newsletter issues.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/PostManager.ts
- server/api/post/add.ts
- app/pages/post/[id].vue
- app/pages/user/[id]/index.vue
- app/pages/publication/[id].vue
- tests/parallel/

## Progress Log
- 2026-12-14: Ticket created.
