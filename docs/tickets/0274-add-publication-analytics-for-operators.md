# Ticket 0274: Add Publication Analytics for Operators

## Status
- State: In Progress
- Priority: Medium
- Next: Run the analytics API and browser tests in CI.

## Goal
Show operators how often they publish and which stories draw visits and discussion. Show trends only when reliable history is available.

## Requirements
- [ ] Authorized operators can see a publication overview and compare stories by publish date, visits, and discussions using available data. Standalone posts do not contribute to publication totals or rankings.
- [ ] Each metric explains what it counts and the period it covers. Label lifetime totals separately from activity within a date range, and do not present visits as unique readers.
- [ ] The view distinguishes no activity from unavailable data so operators can interpret new installations and gaps in historical coverage.
- [ ] Enforce authorization on the server and keep reporting aggregate. Do not expose reader identities, private content, or subscriber contact details, or require third-party tracking for the initial view.

## Tasks
- [x] Inventory publication associations, timestamps, visits, and discussion counts. Define the first metrics, date semantics, and how archived or removed stories affect reporting.
- [x] Build an operator-only overview and a ranked story breakdown using the existing publication administration as the starting point.
- [x] Add focused coverage for publication scope, aggregate counts, authorization, empty data, and publish-date ordering. Document what the numbers mean and what they do not measure.
- [ ] Verify the server and browser coverage and check the operator view at phone and desktop widths.

## Notes
- Start with existing data. The post visit counter stores a running total, not a time series; do not reconstruct historical visit trends from it.
- The first report covers active posts linked through `publicationContent`. It excludes archived, quarantined, deleted, and standalone posts.
- Rankings use publish dates, visits after the initial counter value of one, and retained comments, including nested replies. Each ranking shows up to eight stories. Totals cover all included stories.
- Consider readership trends, newsletter subscriptions, and membership conversion separately once there is a reliable, privacy-preserving source for each. The initial view does not depend on newsletter signup from Ticket 0163 or presentation customization from Ticket 0271.

## Relevant Files
- app/pages/publication/analytics.vue
- server/api/admin/publication/analytics.get.ts
- server/api/publication/posts.ts
- server/utils/repos/ContentManager.ts
- server/utils/repos/PublicationManager.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-22: Moved the panel to its own Publication > Analytics tab and updated the browser test. CI and viewport checks are pending.
- 2026-12-22: Added the analytics panel with ranking controls, metric definitions, and separate messages for no stories and failed loads. Added browser tests for an empty publication, switching rankings, and retrying a failed load. CI and viewport checks are pending.
- 2026-12-22: Defined metrics from existing records and added the admin-only analytics API and server regression coverage. The operator view and CI validation are still pending.
- 2026-12-22: Ticket created.
