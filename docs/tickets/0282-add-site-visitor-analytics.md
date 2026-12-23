# Ticket 0282: Add Site Visitor Analytics

## Status
- State: Planned
- Priority: Medium
- Next: Define what counts as a page view, the first reporting breakdowns, and how long to retain aggregates.

## Goal
Give site administrators a way to see how traffic changes over time, which pages people visit, and where traffic comes from without building individual browsing histories.

## Requirements
- [ ] An admin-only report shows daily page views for a selected date range and breaks them down by page and broad traffic source. Show direct or unknown traffic separately rather than guessing a referrer.
- [ ] Count an eligible page view once for both initial loads and in-app navigation. Do not count prefetches, failed navigations, or background API requests as page views.
- [ ] Label page views separately from any future unique-visitor estimate. Show when collection started, and distinguish periods with no traffic from periods with no collected data.
- [ ] Operators can disable collection. Reports use retained aggregates and do not store raw IP addresses, account identifiers, tracking cookies, full referrer URLs, or URL query strings.

## Tasks
- [ ] Define eligible routes, how private-site traffic is handled, traffic source categories, date boundaries, and retention.
- [ ] Add first-party collection and aggregation without changing existing per-story visit counters.
- [ ] Build the admin report and document metric definitions, collection settings, and retention.
- [ ] Test initial and in-app navigation, prefetch exclusion, administrator access, disabled collection, date boundaries, and missing history.

## Notes
- Ticket 0274 covers publication analytics from existing records. Its lifetime story counters cannot reconstruct daily traffic.
- Start with page views, not unique visitors or session tracking. Consider either separately only if there is a reliable way to measure it without creating individual browsing histories.

## Relevant Files
- app/app.vue
- server/utils/repos/ContentManager.ts
- server/assets/schema.surql
- docs/API.md

## Progress Log
- 2026-12-23: Ticket created.
