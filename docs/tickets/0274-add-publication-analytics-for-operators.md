# Ticket 0274: Add Publication Analytics for Operators

## Status
- State: In Progress
- Priority: Medium
- Next: Check the expanded Analytics totals at phone and desktop widths.

## Goal
Show operators how often they publish and which stories draw visits and discussion. Show trends only when reliable history is available.

## Requirements
- [x] Authorized operators can see a publication overview and compare stories by publish date, visits, and discussions using available data. Standalone posts do not contribute to publication totals or rankings.
- [x] Keep the totals labels concise and document what each metric counts and the period it covers. Distinguish lifetime visits from recent publishing activity and unique readers.
- [x] Totals show active stories published in the last 30 days, active stories with and without a required membership tier, and current publication post alert followers.
- [x] The view distinguishes no activity from unavailable data so operators can interpret new installations and gaps in historical coverage.
- [x] Enforce authorization on the server and keep reporting aggregate. Do not expose reader identities, private content, or subscriber contact details, or require third-party tracking for the initial view.

## Tasks
- [x] Inventory publication associations, timestamps, visits, and discussion counts. Define the first metrics, date semantics, and how archived or removed stories affect reporting.
- [x] Build an operator-only overview and a ranked story breakdown using the existing publication administration as the starting point.
- [x] Add focused coverage for publication scope, aggregate counts, authorization, empty data, and publish-date ordering. Document what the numbers mean and what they do not measure.
- [x] Verify the server and browser coverage in CI.
- [ ] Check the expanded totals at phone and desktop widths.

## Notes
- Start with existing data. The post visit counter stores a running total, not a time series; do not reconstruct historical visit trends from it.
- The first report covers active posts linked through `publicationContent`. It excludes archived, quarantined, deleted, and standalone posts.
- Rankings use publish dates, visits after the initial counter value of one, and retained comments, including nested replies. Each ranking shows up to eight stories. Totals cover all included stories.
- The last-30-days count uses publish dates, not date-stamped visits. The membership split does not override private-site access. Post alert followers are a current count, not newsletter subscribers or membership conversions.
- Consider readership trends, newsletter subscriptions, and membership conversion separately once there is a reliable, privacy-preserving source for each. The initial view does not depend on newsletter signup from Ticket 0163 or presentation customization from Ticket 0271.

## Relevant Files
- app/pages/publication/analytics.vue
- server/api/admin/publication/analytics.get.ts
- server/api/publication/posts.ts
- server/utils/repos/ContentManager.ts
- server/utils/repos/PublicationManager.ts
- shared/types/requests.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-23: Pipeline 76 passed all 824 tests on `43e46060`, including coverage for the recent story count, membership split, and post alert followers. The expanded totals still need a manual check at phone and desktop widths.
- 2026-12-23: Kept the short totals labels and aligned the browser assertions. The API documentation explains what each label counts.
- 2026-12-23: Manual testing confirmed that the initial Analytics view looks good on small screens. Added the last-30-days story count, the membership access split, and post alert followers. Clarified that visits are not unique readers. The expanded totals still need CI and viewport verification.
- 2026-12-23: Pipeline 75 passed the analytics API and restored browser coverage on `65232863`. The browser test verified the empty view, story rankings, totals beyond the eight displayed stories, and retry after a load failure.
- 2026-12-23: The analytics API tests passed in Pipeline 73 and in the sequential server phase of Pipeline 74. They verify admin-only access, the aggregate response, and exclusion of archived and standalone posts.
- 2026-12-22: Moved the panel to its own Publication > Analytics tab and updated the browser test. CI and viewport checks are pending.
- 2026-12-22: Added the analytics panel with ranking controls, metric definitions, and separate messages for no stories and failed loads. Added browser tests for an empty publication, switching rankings, and retrying a failed load. CI and viewport checks are pending.
- 2026-12-22: Defined metrics from existing records and added the admin-only analytics API and server regression coverage. The operator view and CI validation are still pending.
- 2026-12-22: Ticket created.
