# Ticket 0010: Saved Custom Feeds

## Status
- State: In Progress
- Priority: Medium
- Next: Implement saved-preset selection and URL synchronization on feed surfaces; then settle free-text and query-edit behavior.

## Goal
Let any signed-in user create personal, reusable feed presets from selected users, topics, and content types, with broad Any or focused All matching.

## Requirements
- [ ] Any signed-in user can create, rename, delete, and select named presets scoped to their own account.
- [ ] Each preset has a required, nonblank Markdown description of at most 256 characters.
- [ ] A preset can select multiple users, topics, and supported content types.
- [ ] In Any mode, content matches when it satisfies at least one configured filter category; in All mode, it must satisfy every configured category. Empty categories are ignored, and multiple selections within one category match any selected value.
- [ ] Presets use supported sort values and map cleanly to feed query behavior.
- [ ] Selecting a preset applies its filters, match mode, and sort to the URL; reload and browser history restore the active query.
- [ ] Editing a query does not silently overwrite a saved preset; users explicitly update a preset when desired.

## Tasks
- [x] Define the preset data model, account ownership, selected filter values, match mode, and persistence path.
- [x] Implement owner-scoped definition APIs for listing, creating, reading, and updating saved feeds.
- [x] Add owner-scoped definition deletion.
- [x] Add a required, 256-character description to saved feed definitions and the builder.
- [ ] Define whether free-text search is included and how URL edits detach from or update a selected preset.
- [x] Implement a feed-content query path using saved filters, Any/All matching, supported sort values, and pagination.
- [x] Add an authenticated create-feed entry point and minimal builder page shell.
- [ ] Add feed UI for managing and selecting presets.
  - [x] Add standalone list, create, edit, and delete pages/actions.
  - [ ] Add preset selection to feed surfaces with URL synchronization.
- [x] Add focused backend coverage for definition ownership, CRUD, validation, Any/All matching, sort defaults, and pagination.
- [ ] Add focused UI coverage for preset selection, URL synchronization, reload/history, and query edits.
  - [x] Cover saved-feed create, list, edit, delete, and management-page navigation.
  - [ ] Cover preset selection, URL synchronization, reload/history, and query edits.

## Notes
- Saved presets should use the shared filter schema and query-string behavior from Ticket 0015.
- Persisted default feed and sort preferences are tracked separately in Ticket 0070; coordinate the settings model without conflating defaults with saved presets.
- Keep the initial scope to personal, account-owned presets built from existing filters; do not add public feed sharing, new ranking algorithms, or social-network discovery features without a separate product decision.
- Owner-scoped definitions and paginated content reads are implemented. The standalone `/feeds` builder and list support create, edit, and delete; selecting a preset from a feed and URL synchronization remain outstanding.
- Saved definitions include a required description, users, topics, content types, match mode, and sort; text search remains an open product decision.
- Curated feeds based on topics, users, and content types are preferred over broad topic categories.
- Bluesky's observed interface makes selectable feeds and shareable searches visible. Use that as a discoverability reference, not as evidence to copy its network-specific feeds or hashtag model.

## Relevant Files
- app/pages/feed.vue
- app/pages/feed/home.vue
- app/pages/feeds/builder.vue
- app/pages/feeds/saved.vue
- app/pages/feed/search.vue
- app/utils/cache.ts
- docs/API.md
- server/api/feed/index.ts
- server/api/feed/add.ts
- server/api/feed/[id].ts
- server/api/feed/[id]/delete.ts
- server/api/feed/[id]/items.ts
- server/api/feed/[id]/update.ts
- server/api/feed/search.ts
- server/assets/migrations/2026.6.8.surql
- server/assets/schema.surql
- server/utils/feedPagination.ts
- server/utils/repos/FeedManager.ts
- shared/types/index.ts
- tests/parallel/saved-feeds.server.test.ts
- tests/parallel/saved-feeds.browser.test.ts

## Progress Log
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
