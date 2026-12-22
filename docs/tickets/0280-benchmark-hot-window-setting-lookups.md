# Ticket 0280: Benchmark Hot Window Setting Lookups

## Status
- State: Planned
- Priority: Medium
- Next: Set up topic-feed fixtures and measure the separate settings read on the deployed SurrealDB version.

## Goal
Measure whether reading the Hot window setting in the ranking query speeds up the feed without changing its results or order.

## Requirements
- [ ] Compare the current separate settings read, a lookup inside `fn::sort_hot`, and a single settings binding before the ranking `SELECT` on the deployed SurrealDB version.
- [ ] Verify identical ordering for the same candidates at representative sizes with the Hot window both set and unset.
- [ ] Record query and end-to-end p50/p95 latency for each approach. Include Popular as a comparison because its feed guard already reads settings.
- [ ] Record the decision and keep the current approach unless the measurements justify changing it.

## Tasks
- [ ] Prepare an isolated dataset on the deployed SurrealDB version and fix the ranking time for ordering comparisons.
- [ ] Run all three approaches against the individual topic Hot feed and use Popular as a comparison. Capture ordering and latency under the same conditions.
- [ ] Record the results and recommend whether to retain or change the settings lookup.

## Notes
- Ticket 0173 completed the configurable Hot ranking feature. This follow-up compares lookup performance; it does not change the ranking formula.
- SurrealDB 3.3.5 caches raw record reads per transaction, but each dereference still processes the fetched record. It supports optional arguments, not default expressions in function signatures. Verify that an in-function lookup does not mistake an explicit `NONE` for permission to use a configured window.

## Relevant Files
- server/assets/schema.surql
- server/utils/repos/FeedManager.ts
- server/api/topic/[topic]/feed.ts
- server/api/feed/
- tests/sequential/09-feeds.server.test.ts

## Progress Log
- 2026-12-22: Ticket created.
