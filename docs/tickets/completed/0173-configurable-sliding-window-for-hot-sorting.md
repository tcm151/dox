# Ticket 0173: Configurable Sliding Window for Hot Sorting

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Let administrators choose how much Hot ranking favors recent content. A shorter window favors newer items; a longer one lets older items with stronger scores compete. Age changes rank, not eligibility.

## Requirements
- [x] An optional `feeds.hot.window` setting accepts whole hours from 1 to 720. Leaving it unset uses the previous ranking formula for fresh and upgraded installations.
- [x] Configured Hot ranking uses the age-decay formula below for every current `fn::sort_hot` caller. It preserves the underlying score, eligibility filters, and existing tie-breakers.
- [x] Hot remains the default sort, explicit New and Top behavior stays unchanged, and Topics Hot activity counts are not unintentionally changed.
- [x] Tests show a rank change when the configured window changes or time advances, preserve the current ordering when the setting is unset, and confirm older items remain eligible.

## Tasks
- [x] Define the window setting, default, bounds, and its relationship to `feeds.hot.recency`.
- [x] Draft and review the fresh schema and release-based migration before changing application code.
- [x] Update settings validation, shared types, Admin Settings, and feed queries to use the persisted value. Document how to restore the previous ranking.
- [x] Add focused tests for configuration bounds, ranking changes, and unchanged New, Top, and Topics behavior.
- [x] Run the fresh-schema, release-upgrade, server, and browser checks in CI.

## Notes
- Ticket 0153 owns `feeds.hot.recency`, which counts recent activity in the Topics listing. That setting remains independent of content ranking, including on an individual topic's content feed.
- Ticket 0280 tracks the performance comparison. The existing settings lookup remains unchanged.

## Design

- When configured, compute `score / (1 + ageHours / windowHours)^2`, with age measured from the query's ranking time and clamped at zero. At one window old a positive score contributes a quarter of its original value, not zero. Keep the existing signed-score behavior.
- With no configured window, keep `score / max(1, ageHours)^2`. In Admin Settings, display a blank value as the current default behavior; clearing a saved value restores it.
- Test with a score of 5 at one hour old and a score of 20 at ten hours old. At a 2-hour window the newer item leads; at 24 hours the older item leads. Advancing the same 2-hour example by 20 hours makes the older, higher-scoring item lead. These cases distinguish decay from a constant rescale or cutoff.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/FeedManager.ts
- server/api/feed/
- server/api/post/index.ts
- server/api/thread/index.ts
- server/api/feed/topics.ts
- server/api/topic/[topic]/feed.ts
- shared/types/index.ts
- server/utils/repos/SettingsManager.ts
- app/pages/admin/settings.vue
- docs/API.md
- tests/sequential/01-migrations.server.test.ts
- tests/sequential/09-feeds.server.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/26-feed-settings.browser.test.ts

## Progress Log
- 2026-12-22: Closed the feature using the existing CI evidence. Moved the unrun lookup benchmark to Ticket 0280.
- 2026-12-21: Pipeline run 56 passed on `ad471ca8` with the release-upgrade, ranking, settings bounds, and Admin Settings save/clear checks. The deployed-database benchmark is still open.
- 2026-12-18: Added the optional Hot window after schema approval. Topics activity and the default formula are unchanged. Tests cover ranking, settings, and migration replay. CI and benchmarking are pending.
- 2026-12-03: Ticket created.
