# Ticket 0173: Configurable Sliding Window for Hot Sorting

## Status
- State: In Progress
- Priority: Medium
- Next: Benchmark the three Hot window lookup approaches on the deployed SurrealDB version and record the ordering and latency results.

## Goal
Let administrators choose how much Hot ranking favors recent content. A shorter window favors newer items; a longer one lets older items with stronger scores compete. Age changes rank, not eligibility.

## Requirements
- [x] An optional `feeds.hot.window` setting accepts whole hours from 1 to 720. Leaving it unset uses the previous ranking formula for fresh and upgraded installations.
- [x] Configured Hot ranking uses the age-decay formula below for every current `fn::sort_hot` caller. It preserves the underlying score, eligibility filters, and existing tie-breakers.
- [x] Hot remains the default sort, explicit New and Top behavior stays unchanged, and Topics Hot activity counts are not unintentionally changed.
- [x] Tests show a rank change when the configured window changes or time advances, preserve the current ordering when the setting is unset, and confirm older items remain eligible.
- [ ] Record benchmark results and a decision on where to read the Hot window before closing this ticket. Keep the current implementation unless the results justify changing it.

## Tasks
- [x] Define the window setting, default, bounds, and its relationship to `feeds.hot.recency`.
- [x] Draft and review the fresh schema and release-based migration before changing application code.
- [x] Update settings validation, shared types, Admin Settings, and feed queries to use the persisted value. Document how to restore the previous ranking.
- [x] Add focused tests for configuration bounds, ranking changes, and unchanged New, Top, and Topics behavior.
- [x] Run the fresh-schema, release-upgrade, server, and browser checks in CI.
- [ ] Benchmark the individual topic Hot feed on the deployed SurrealDB version: compare the current separate settings read, a lookup inside `fn::sort_hot`, and a single settings binding before the ranking `SELECT`. Use the same candidate sets at representative sizes, verify identical ordering with the window set and unset, and record query and end-to-end p50/p95 latency. Include Popular as a comparison because its feed guard already reads settings.

## Notes
- Ticket 0153 owns `feeds.hot.recency`, which counts recent activity in the Topics listing. That setting remains independent of content ranking, including on an individual topic's content feed.
- SurrealDB 3.3.5 caches raw record reads per transaction, but each dereference still processes the fetched record. It supports optional arguments, not default expressions in function signatures. A fallback inside the function also treats explicit `NONE` as a request to read settings rather than force legacy ranking.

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
- 2026-12-21: [Pipeline run 56](https://github.com/tcm151/dox/actions/runs/50525321872/job/155899561346) passed on `ad471ca8` with the release-upgrade, ranking, settings bounds, and Admin Settings save/clear checks. The deployed-database benchmark is still open.
- 2026-12-18: Added the optional Hot window after schema approval. Topics activity and the default formula are unchanged. Tests cover ranking, settings, and migration replay. CI and benchmarking are pending.
- 2026-12-03: Ticket created.
