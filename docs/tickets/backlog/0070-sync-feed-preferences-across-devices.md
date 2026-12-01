# Ticket 0070: Sync Feed Preferences Across Devices

## Status
- State: Deferred
- Priority: Low
- Next: Define the account preference contract and account-switch behavior

## Goal
Persist feed and comment sorting choices in account settings so they follow a signed-in user across devices instead of remaining browser-local.

## Requirements
- [ ] Users can choose a default home feed and feed sort in settings.
- [ ] Feed and comment sort preferences persist and are restored after reload or sign-in on another device.
- [ ] Preferences are isolated to the signed-in account; switching accounts never applies or exposes another account's saved values.
- [ ] Missing or invalid stored values fall back to sensible defaults.

## Tasks
- [ ] Add typed feed and comment preference fields with schema, migration, and account-creation defaults.
- [ ] Add settings controls and explicit save/reset behavior.
- [ ] Replace the relevant browser-local cache values with account preferences.
- [ ] Add tests for persistence, defaults, restored feed behavior, and account switching.

## Notes
- The current `feed.type`, `feed.sort`, and `comments.sort` values are stored in browser-local cache scoped to the signed-in user.
- Initial home-feed values are `popular` and `new`; supported sorting values are `new`, `hot`, and `top`.
- Keep this to the existing home-feed and comment-sort choices; it does not add feed sources, ranking algorithms, or presentation settings. Saved filter presets are separate in Ticket 0010.
- Competitive research found visible feed and comment sort controls, but did not establish competitors' persistence behavior. This ticket addresses cross-device continuity for ClassicForum's existing choices, not feature parity with a specific ranking menu.

## Relevant Files
- app/utils/userSettings.ts
- app/pages/settings/preferences.vue
- app/pages/feed/home.vue
- app/components/lists/Feed.vue
- app/pages/post/[id].vue
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/2026.6.1.surql
- tests/parallel/threads.server.test.ts

## Progress Log
- 2026-11-30: Clarified per-account isolation and the boundary between persisted sort preferences and saved feed presets.
- 2026-10-26: Ticket created.
