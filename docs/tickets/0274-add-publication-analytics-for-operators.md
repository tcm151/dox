# Ticket 0274: Add Publication Analytics for Operators

## Status
- State: Planned
- Priority: Medium
- Next: Audit the existing publication and post counters, then identify which operator questions they can answer without collecting new data.

## Goal
Give operators a publication analytics view that shows how often they publish, which stories attract visits and discussion, and what has changed over time where reliable history exists.

## Requirements
- [ ] Authorized operators can see a publication overview and compare stories by publish date, visits, and discussions using available data. Standalone posts do not contribute to publication totals or rankings.
- [ ] Each metric explains what it counts and the period it covers. Label lifetime totals separately from activity within a date range, and do not present visits as unique readers.
- [ ] The view distinguishes no activity from unavailable data so operators can interpret new installations and gaps in historical coverage.
- [ ] Enforce authorization on the server and keep reporting aggregate. Do not expose reader identities, private content, or subscriber contact details, or require third-party tracking for the initial view.

## Tasks
- [ ] Inventory publication associations, timestamps, visits, and discussion counts. Define the first metrics, date semantics, and how archived or removed stories affect reporting.
- [ ] Build an operator-only overview and a ranked story breakdown using the existing publication administration as the starting point.
- [ ] Add focused coverage for publication scope, aggregate counts, authorization, empty data, and date boundaries for time-based metrics. Document what the numbers mean and what they do not measure.

## Notes
- Start with existing data. The post visit counter stores a running total, not a time series; do not reconstruct historical visit trends from it.
- Consider readership trends, newsletter subscriptions, and membership conversion separately once there is a reliable, privacy-preserving source for each. The initial view does not depend on newsletter signup from Ticket 0163 or presentation customization from Ticket 0271.

## Relevant Files
- app/pages/admin/publication.vue
- server/api/publication/posts.ts
- server/utils/repos/ContentManager.ts
- server/utils/repos/PublicationManager.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts

## Progress Log
- 2026-12-22: Ticket created.
