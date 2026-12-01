# Ticket 0070: Sync Feed Preferences Across Devices

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Persist feed and comment sorting choices in account settings so they follow a signed-in user across devices instead of remaining browser-local.

## Requirements
- [x] Users can choose a default home feed and feed sort in settings.
- [x] Feed and comment sort preferences persist and are restored after reload or sign-in on another device.
- [x] Preferences are isolated to the signed-in account; switching accounts never applies or exposes another account's saved values.
- [x] Missing values are backfilled to defaults; invalid values are rejected by schema and API validation.

## Tasks
- [x] Add typed feed and comment preference fields with schema, migration, and account-creation defaults.
- [x] Add settings controls and explicit save/reset behavior.
- [x] Replace the relevant browser-local cache values with account preferences.
- [x] Add tests for persistence, defaults, restored feed behavior, and account switching.

## Notes
- Before this change, `feed.type`, `feed.sort`, and `comments.sort` were stored in browser-local cache scoped to the signed-in user.
- Defaults are `popular` for the home feed and `hot` for both feed and comment sorting; supported sorting values are `new`, `hot`, and `top`.
- Schema defaults and the migration backfill missing values; schema assertions and API validation reject invalid values rather than silently normalizing them.
- Feed and comment sort controls change only the current view; persisted defaults are configured on Preferences and take effect on later views or reloads.
- Keep this to the existing home-feed and comment-sort choices; it does not add feed sources, ranking algorithms, or presentation settings. Saved filter presets are separate in Ticket 0010.
- Competitive research found visible feed and comment sort controls, but did not establish competitors' persistence behavior. This ticket addresses cross-device continuity for ClassicForum's existing choices, not feature parity with a specific ranking menu.

## Relevant Files
- app/utils/userSettings.ts
- app/pages/profile/preferences.vue
- app/pages/feed/home.vue
- app/components/lists/HomeFeed.vue
- app/utils/feedDatasource.ts
- app/components/lists/Feed.vue
- app/utils/feedPreferences.ts
- app/pages/post/[id].vue
- app/pages/post/components/CommentSection.vue
- app/pages/link/[id].vue
- app/pages/gallery/[id].vue
- shared/types/index.ts
- server/utils/repos/UserSettingsManager.ts
- server/assets/schema.surql
- server/assets/migrations/2026.6.8.surql
- docs/API.md
- tests/sequential/02-migrations.server.test.ts
- tests/sequential/19-settings.server.test.ts
- tests/parallel/feed.browser.test.ts
- tests/parallel/settings.browser.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-11-30: Completed. `yarn.cmd install --frozen-lockfile`, `yarn.cmd typecheck:golar`, `yarn.cmd typecheck`, and `yarn.cmd build` passed. `yarn.cmd test` passed 19/19 sequential tests and 74/76 parallel tests; the search-autocomplete and quarantined-thread browser failures passed in focused reruns. Focused Preferences tests passed, including sign-in restoration and account isolation. No tag or push was made.
- 2026-11-30: Added typed account defaults and a forward migration; a disposable v6.7-to-v6.8 probe confirmed backfill, fresh defaults, preservation of existing settings, and schema validation.
- 2026-11-30: Reactivated for implementation. Preferences-page Save/Cancel persists account defaults; feed and comment controls remain temporary view choices. Each browser loads account defaults after sign-in or reload; no live cross-browser updates are planned.
- 2026-11-30: Clarified per-account isolation and the boundary between persisted sort preferences and saved feed presets.
- 2026-10-26: Ticket created.
