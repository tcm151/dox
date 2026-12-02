# Ticket 0010: Saved Custom Feeds

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Let any signed-in user create personal, reusable feed presets from selected users, topics, and content types, with broad Any or focused All matching.
Owners can keep feeds private or make them public; anyone can browse public feeds, and signed-in users can follow them.

## Requirements
- [x] Any signed-in user can create, rename, delete, and select named presets scoped to their own account.
- [x] Each preset has a required, nonblank Markdown description of at most 256 characters.
- [x] A preset can select multiple users, topics, and supported content types.
- [x] Any/All matching applies only to selected users and topics; selected content types always apply. Empty categories are ignored, and multiple selections within one category match any selected value.
- [x] Presets use supported sort values and map cleanly to feed query behavior.
- [x] Opening a preset applies its saved filters and default sort on a dedicated route with no query parameters; sort changes are local and reset to the saved default on reload.
- [x] Viewing or locally sorting a saved feed does not update its definition; changes remain explicit through the edit form.
- [x] Public feeds are private by default and can be made public or private only by their owner.
- [x] Anyone can discover and view public feeds without following them; private feeds remain owner-only.
- [x] Signed-in users can follow public feeds, and followed public feeds appear read-only in Your Feeds.
- [x] Follows persist while a feed is private, become visible again when it is public, and are removed when the feed is deleted.

## Tasks
- [x] Define the preset data model, account ownership, selected filter values, match mode, and persistence path.
- [x] Implement owner-scoped definition APIs for listing, creating, reading, and updating saved feeds.
- [x] Add owner-scoped definition deletion.
- [x] Add a required, 256-character description to saved feed definitions and the builder.
- [x] Keep free-text search out of saved feeds; preset edits remain explicit.
- [x] Implement a feed-content query path using saved filters, Any/All matching, supported sort values, and pagination.
- [x] Add an authenticated create-feed entry point and minimal builder page shell.
- [x] Add feed UI for managing and selecting presets.
  - [x] Add standalone list, create, edit, and delete pages/actions.
  - [x] Add dedicated saved-feed pages with local sorting.
- [x] Add focused backend coverage for definition ownership, CRUD, validation, Any/All matching, sort defaults, and pagination.
- [x] Add focused UI coverage for dedicated route navigation, local sorting, reload defaults, and filter results.
  - [x] Cover saved-feed create, list, edit, delete, and management-page navigation.
  - [x] Cover dedicated feed navigation, local sorting, reload defaults, and filter results.
- [x] Add private-by-default visibility, user-level follows, and computed feed followers to the schema and active migration.
- [x] Add public directory, anonymous public reads, and authenticated follow/unfollow API workflows.
- [x] Add builder visibility controls and read-only followed-feed actions.
- [x] Add focused browser coverage for public discovery, follow lifecycle, privacy transitions, and deletion cleanup.

## Notes
- Saved presets use the shared filter schema from Ticket 0015; the dedicated `/feeds/:id` route has no query parameters.
- Persisted default feed and sort preferences are tracked separately in Ticket 0070; coordinate the settings model without conflating defaults with saved presets.
- Public sharing is an approved extension: feeds default private; public feeds are browsable without following; signed-in users can follow them; follows remain while feeds are private; followers have read-only access.
- The `feeds.discover` setting gates Home feed viewing only; saved-feed routes are gated by `feeds.saved`.
- Owner-scoped definitions and paginated content reads are implemented. The standalone `/feeds` builder and list support create, edit, and delete; the dedicated feed page uses local sorting.
- Saved definitions include a required description, users, topics, content types, match mode, and sort; free-text search is out of scope.
- Curated feeds based on topics, users, and content types are preferred over broad topic categories.
- Bluesky's observed interface makes selectable feeds and shareable searches visible. Use that as a discoverability reference, not as evidence to copy its network-specific feeds or hashtag model.

## Relevant Files
- app/pages/feed.vue
- app/pages/feed/home.vue
- app/pages/feeds/builder.vue
- app/pages/feeds/saved.vue
- app/pages/feeds/discover.vue
- app/pages/feeds/[id].vue
- app/components/system/previews/FeedPreview.vue
- app/components/system/FeedOptions.vue
- app/components/lists/Feed.vue
- app/utils/data.ts
- app/pages/feed/search.vue
- app/utils/cache.ts
- docs/API.md
- server/api/feed/index.ts
- server/api/feed/add.ts
- server/api/feed/[id].ts
- server/api/feed/[id]/delete.ts
- server/api/feed/[id]/items.ts
- server/api/feed/[id]/update.ts
- server/api/feed/[id]/follow.ts
- server/api/feed/[id]/unfollow.ts
- server/api/feed/discover.ts
- server/api/feed/search.ts
- server/assets/migrations/2026.6.8.surql
- server/assets/schema.surql
- server/utils/feedPagination.ts
- server/utils/repos/FeedManager.ts
- shared/types/index.ts
- tests/parallel/saved-feeds.server.test.ts
- tests/parallel/saved-feeds.browser.test.ts

## Progress Log
- 2026-12-02: Completed public feed sharing and browser coverage for discovery, follow lifecycle, privacy transitions, and deletion cleanup; focused browser tests pass (2/2).
- 2026-12-02: Approved public/private sharing; schema, migration, API workflows, and UI are implemented. Direct upgrade from v2026.6.7, focused server tests (12/12), and typecheck pass; browser coverage remains.
- 2026-12-02: Completed dedicated saved-feed pages, shared preview/actions, user/topic-only Any/All matching with always-applied type filters, and focused server/browser validation.
- 2026-12-02: Completed the standalone saved-feed list and builder flows for create, edit, and delete; Home now links to "Your Feeds". Focused browser coverage passes.
- 2026-12-02: Moved the builder and saved-feed list to standalone `/feeds` routes outside the discovery tabstrip.
- 2026-12-02: Fixed builder save submission and added focused browser coverage for creation and listing.
- 2026-12-02: Added builder editing by feed ID and confirmed deletion from the saved-feed list, with focused browser coverage.
- 2026-12-02: Moved the authenticated saved-feed list to a dedicated page.
- 2026-12-02: Connected the builder form to the authenticated saved-feed create endpoint.
- 2026-12-02: Added required saved-feed descriptions with a 256-character limit to the schema, API, and builder.
- 2026-12-01: Added an authenticated create-feed entry point on Home and the empty builder page shell; editor controls remain to be designed.
- 2026-12-01: Completed owner-scoped feed deletion and paginated item queries; focused tests passed (10/10) and typecheck passed.
- 2026-12-01: Verified the saved-feed definition API slice with focused endpoint tests and typecheck.
- 2026-12-01: Implemented owner-scoped saved-feed definition listing, creation, retrieval, and updates.
- 2026-12-01: Started the initial feed scope: selected users, topics, and content types with global Any/All matching.
- 2026-12-01: Returned to Planned to resume the Phase C3 curated-feed work.
- 2026-11-30: Confirmed curated presets should combine topics, users, and content types instead of introducing topic categories.
- 2026-11-30: Clarified personal ownership, existing filter scope, and safe URL/edit behavior from the competitive review.
- 2026-04-13: Ticket created.
