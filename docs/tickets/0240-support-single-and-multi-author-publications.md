# Ticket 0240: Support Single- and Multi-Author Publications

## Status
- State: In Progress
- Priority: Medium
- Next: Add admin UI for creating and viewing the single publication.

## Goal
Add a publication identity that can be operated by one user or shared by multiple authors. Let long-form posts appear under a recognizable publication while preserving each author's byline.

## Requirements
- [ ] An administrator can create and operate the single publication as its initial owner and author.
- [ ] An installation has one publication, which may have multiple authorized contributors.
- [ ] A publication can authorize multiple user accounts to contribute posts.
- [ ] Posts published to a publication retain their individual author and display the publication identity.
- [ ] A public publication page presents its identity and published posts; existing personal posts and profiles continue to work.
- [ ] Server-side authorization prevents users from managing publications or publishing on their behalf without permission.

## Tasks
- [x] Define the publication data model, ownership, author roles, and post relationship.
- [ ] Add persistence, APIs, and any required schema migration for publications and authorized authors.
  - [x] Add the publication and generic content-association schema and shared types.
  - [x] Add admin-only APIs to create and read the single publication.
  - [ ] Add contributor-management persistence and APIs.
- [ ] Add publication creation and management UI, including contributor management.
- [ ] Connect post creation and display to publications while preserving existing personal-post behavior.
- [ ] Add focused tests for ownership, multi-author publishing, authorization, and publication pages.

## Notes
- This foundation supports both a single-user-operated publication and a publication with multiple authors; it should not require separate product modes.
- Ticket 0037 covers free email subscriptions to creator/publication posts. Ticket 0241 covers paid post access.
- The initial model assumes one publication per server. It supports multiple contributors without introducing separate publication membership Products.
- An administrator creates the single supported publication and is its initial owner; contributor-management workflows are a follow-up slice.
- Membership Products and publication content share one server-wide tier ladder. A membership at level N grants access to publication content requiring level N or lower.
- Ticket 0245 tracks future compensation for publication authors. This ticket establishes publication ownership and contributor authorship but does not define or implement earnings and payouts.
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
- server/api/admin/publication/
- server/utils/repos/PublicationManager.ts
- tests/parallel/publication.server.test.ts

## Progress Log
- 2026-12-15: Implemented admin-only creation and read APIs for the single publication; the creating administrator becomes its owner.
- 2026-12-15: Clarified the one-publication-per-server assumption, shared membership tiers, and future author compensation scope.
- 2026-12-14: Ticket created.
