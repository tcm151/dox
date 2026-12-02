# Ticket 0010: Saved Custom Feeds

## Status
- State: Planned
- Priority: Medium
- Next: Define preset ownership, saved fields, and URL-edit behavior

## Goal
Enable users to save reusable feed presets with filter and sort settings.

## Requirements
- [ ] Users can create, rename, delete, and select named presets owned by their account.
- [ ] Presets use supported search filters and sort values and map cleanly to feed query behavior.
- [ ] Presets can combine topics, users, and content types without requiring a topic-category taxonomy.
- [ ] Selecting a preset applies its query state to the URL; reload and browser history restore the active query.
- [ ] Editing a query does not silently overwrite a saved preset; users explicitly update a preset when desired.

## Tasks
- [ ] Define the preset data model, account ownership, and persistence path.
- [ ] Define whether free-text search is included and how ad-hoc URL edits detach from or update a selected preset.
- [ ] Add feed UI for creating, renaming, deleting, saving, and selecting presets.
- [ ] Apply preset values to feed/search API requests.
- [ ] Add focused coverage for preset ownership, CRUD, URL synchronization, and query edits.

## Notes
- Saved presets should use the shared filter schema and query-string behavior from Ticket 0015.
- Persisted default feed and sort preferences are tracked separately in Ticket 0070; coordinate the settings model without conflating defaults with saved presets.
- Keep the initial scope to personal, account-owned presets built from existing filters; do not add public feed sharing, new ranking algorithms, or social-network discovery features without a separate product decision.
- Curated feeds based on topics, users, and content types are preferred over broad topic categories.
- Bluesky's observed interface makes selectable feeds and shareable searches visible. Use that as a discoverability reference, not as evidence to copy its network-specific feeds or hashtag model.

## Relevant Files
- app/pages/feed.vue
- app/pages/feed/search.vue
- app/utils/cache.ts
- server/api/feed/search.ts

## Progress Log
- 2026-12-01: Returned to Planned to resume the Phase C3 curated-feed work.
- 2026-11-30: Confirmed curated presets should combine topics, users, and content types instead of introducing topic categories.
- 2026-11-30: Clarified personal ownership, existing filter scope, and safe URL/edit behavior from the competitive review.
- 2026-04-13: Ticket created.
