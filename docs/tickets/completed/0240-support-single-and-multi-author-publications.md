# Ticket 0240: Support Single- and Multi-Author Publications

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Add a publication identity that can be operated by one user or shared by multiple authors. Let long-form posts appear under a recognizable publication while preserving each author's byline.

## Requirements
- [x] An administrator can create and operate the single publication as its initial owner and author.
- [x] Administrators can enable or disable publication workflows without deleting existing content or revoking member access.
- [x] An installation has one publication, which may have multiple authorized contributors.
- [x] A publication can authorize multiple user accounts to contribute posts.
- [x] Posts published to a publication retain their individual author byline, and Home presents the publication identity.
- [x] In publication mode, Home presents only posts associated with the publication; personal posts and profiles continue to work outside publication mode.
- [x] Server-side authorization prevents users from managing publications or publishing on their behalf without permission.

## Tasks
- [x] Define the publication data model, ownership, author roles, and post relationship.
- [x] Add persistence, APIs, and any required schema migration for publications and authorized authors.
  - [x] Add the publication and generic content-association schema and shared types.
  - [x] Add admin-only APIs to create and read the single publication.
  - [x] Add contributor-management persistence and APIs.
- [x] Add publication creation and management UI, including contributor management.
  - [x] Add admin UI to create and view the single publication.
  - [x] Add an installation setting that gates new publication workflows.
  - [x] Add contributor management UI.
- [x] Connect post creation and display to publications while preserving existing personal-post behavior.
- [x] Add focused tests for ownership, multi-author publishing, authorization, and the publication-mode Home feed.

## Notes
- This foundation supports both a single-user-operated publication and a publication with multiple authors; it should not require separate product modes.
- Ticket 0037 covers free email subscriptions to creator/publication posts. Ticket 0241 covers paid post access.
- The initial model assumes one publication per server. It supports multiple contributors without introducing separate publication membership Products.
- An administrator creates the single supported publication and is its initial owner; authorized contributors retain their individual bylines.
- `publications.enabled` defaults to off. Disabling it hides publication controls and blocks new publication changes without deleting existing content or changing member access.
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
- app/pages/feed/home.vue
- app/components/lists/PublicationHome.vue
- app/pages/admin/settings.vue
- app/utils/settings.ts
- server/utils/repos/SettingsManager.ts
- server/utils/repos/ThreadManager.ts
- server/api/publication/
- tests/parallel/
- server/api/admin/publication/
- server/utils/repos/PublicationManager.ts
- app/pages/admin.vue
- app/pages/admin/publication.vue
- tests/parallel/admin-settings.browser.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/parallel/publication.server.test.ts
- tests/parallel/publication.browser.test.ts

## Progress Log
- 2026-12-15: Made publication mode use Home for the publication's associated post feed, kept the name in the Home header, and verified the feed and bylines with focused server and browser tests.
- 2026-12-15: Validated the publication setting with the ordered sequential suite (44 passed); the Admin Settings browser test for the toggle passed, while an unrelated secondary-button color assertion failed.
- 2026-12-15: Added the default-off publication setting, Admin > Publishing control, and server-side creation gate; disabling it preserves existing publication data and member access.
- 2026-12-15: Added the admin UI to create and view the single publication; the focused browser test and typecheck pass.
- 2026-12-15: Implemented admin-only creation and read APIs for the single publication; the creating administrator becomes its owner.
- 2026-12-15: Clarified the one-publication-per-server assumption, shared membership tiers, and future author compensation scope.
- 2026-12-14: Ticket created.
