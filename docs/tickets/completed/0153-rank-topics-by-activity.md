# Ticket 0153: Rank Topics By Activity

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Make the Topics feed ranking reflect active content activity as well as topic score. Allow admins to configure the recency window used by Hot.

## Requirements
- [x] New sorts by latest active content activity, then by `topic.firstUsed` newest-first, then by topic ID; unused topics remain last.
- [x] Hot ranks by the number of active feed items within the configured recency window, then by latest activity and stable tie-breakers.
- [x] Top sorts by topic score plus the number of active feed items associated with the topic.
- [x] Hot recency is configurable in whole hours, defaults to 24, and accepts values from 1 through 720.
- [x] Active content counts include posts, links, top-level threads, and galleries; archived content and thread replies are excluded.
- [x] Existing Topics feed availability, pagination, default Hot sort, and explicit New/Top choices continue to work.

## Tasks
- [x] Add `feeds.hot.recency` to the fresh schema, next-release migration, shared type, settings validation, and Admin Feeds UI.
- [x] Update the Topics endpoint to rank from active feed records using the agreed New, Hot, and Top metrics.
- [x] Add focused settings and ranking tests, validate the migration against the previous release schema, and update API documentation.

## Notes
- Ticket 0143 established the paginated Topics feed and Hot default. This ticket extends its ranking without changing other topic listings.
- The approved setting is `feeds.hot.recency`, stored as an integer number of hours with a 24-hour default and a 1–720 bound.
- New uses the existing `topic.firstUsed` value as its secondary key, newest-first.
- Existing `topic.score` already incorporates visits; Top adds active content count to that score.
- Hot uses an in-window active item count rather than per-item decay.

## Relevant Files
- server/api/feed/topics.ts
- server/assets/schema.surql
- server/assets/migrations/2026.6.7.surql
- shared/types/index.ts
- server/utils/SettingsManager.ts
- app/pages/admin/settings.vue
- tests/sequential/09-topic-feed.server.test.ts
- tests/sequential/19-settings.server.test.ts
- tests/parallel/settings.browser.test.ts
- app/utils/settings.ts
- server/utils/feedPagination.ts
- docs/API.md

## Progress Log
- 2026-11-29: Completed. Migration probe verified the 24-hour default against the v2026.6.6 schema; `yarn.cmd typecheck` passed; `yarn.cmd test` passed (287/287).
- 2026-11-29: Ticket created and implementation started; the user approved the proposed schema shape and bounds.
