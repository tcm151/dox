# Ticket 0173: `Configurable Sliding Window for Hot Sorting`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the setting, default, and bounds for the Hot window denominator.`

## Goal
Use a sliding time window for Hot-sorted feed items, with the denominator in database Hot scoring controlled by configuration instead of hard-coded in the sorting function.

## Requirements
- [ ] Hot ranking uses a window anchored to the current time, with its denominator or window size supplied to the database Hot-scoring function.
- [ ] The window is configurable with a documented default and validated bounds, and the configured value reaches every current `fn::sort_hot` caller.
- [ ] Hot remains the default sort, explicit New and Top behavior stays unchanged, and Topics Hot activity counts are not unintentionally changed.
- [ ] Tests demonstrate ranking behavior as the window advances and with different valid configured values.

## Tasks
- [ ] Define the window setting, default, bounds, and its relationship to the existing `feeds.hot.recency` setting.
- [ ] Update the database Hot-scoring function, fresh schema and migration, and all current callers to use the configured window.
- [ ] Add or update settings validation, shared types, and admin configuration UI as required.
- [ ] Add focused tests for window movement, configuration bounds, and preserved New, Top, and Topics behavior.

## Notes
- `fn::sort_hot` currently divides score by `age_hours^2` and is shared by multiple content feeds.
- Ticket 0153 introduced `feeds.hot.recency` for Topics active-content counts; preserve that behavior unless the setting is intentionally unified.
- Assumption to check: this applies to all current `fn::sort_hot` callers, not only the Posts endpoint.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/2026.6.7.surql
- server/utils/repos/FeedManager.ts
- server/api/post/index.ts
- server/api/thread/index.ts
- server/api/feed/topics.ts
- shared/types/index.ts
- app/utils/settings.ts
- server/utils/repos/SettingsManager.ts
- app/pages/admin/settings.vue
- tests/sequential/09-feeds.server.test.ts
- tests/sequential/09-topic-feed.server.test.ts
- tests/sequential/19-settings.server.test.ts

## Progress Log
- 2026-12-03: Ticket created.
