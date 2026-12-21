# Ticket 0248: Add an Editorial Publication Homepage

## Status
- State: `In Progress`
- Priority: `Medium`
- Next: Verify the updated homepage and redirect cases in CI, then check the editorial layout at desktop and mobile widths.

## Goal
Give publication-mode sites an optional editorial homepage at the site root while keeping the tabbed Classic Feed available separately.

## Requirements
- [x] An administrator can configure `publications.home` and `publications.feed`. Publication mode requires at least one, and the Personal Blog setup profile enables only the editorial homepage.
- [x] When publication mode and the setting are enabled, `/` renders the masthead, a lead story, supporting cards, and a compact headline rail. Remaining stories appear in the paginated grid without duplicates. The highlights stack on phones in newest-first order.
- [x] With Classic Feed enabled, the homepage links to `/feed`, where configured tabs remain available. When it is disabled, feed pages are unavailable in publication mode. Outside publication mode, the switch does not affect feed navigation.
- [ ] With publications and the Home feed enabled but the homepage option off, the Publication tab at `/feed/publication` replaces Home. Existing `/feed/home` bookmarks redirect there.
- [ ] Existing installations receive the default through migration. Both views preserve paid-content redaction, visibility preferences, and private-site access.

## Tasks
- [x] Define the setting, schema default, migration, shared type, and request validation.
- [x] Add the setting to Admin Settings and wire the homepage and Classic Feed navigation.
- [x] Add an editorial layout that reuses publication feed data, paging, and preview access rules.
- [x] Add focused server and browser coverage for the setting, both navigation modes, and access boundaries.
- [x] Update the API and architecture documentation.
- [ ] Run the targeted validation and check the editorial layout at desktop and mobile widths.

## Notes
- Ticket 0240 supplied the publication view previously embedded in `/feed/home`. It now has a dedicated feed page.
- Ticket 0258 can build on this opt-in homepage when adding a custom site homepage.
- This changes page navigation, not the availability of feed APIs or content data.
- Ticket 0190 supplies the Personal Blog setup profile.

## Relevant Files
- app/middleware/homePage.global.ts
- app/pages/index.vue
- app/pages/feed.vue
- app/pages/feed/home.vue
- app/pages/admin/settings.vue
- app/pages/feed/publication.vue
- app/components/lists/Feed.vue
- app/components/system/previews/PublicationCard.vue
- app/components/system/previews/PostPreview.vue
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/SettingsManager.ts
- shared/types/index.ts
- docs/API.md
- docs/Architecture.md
- tests/sequential/18-settings.server.test.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts
- tests/parallel/feed-home.browser.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-12-21: [Pipeline run 60](https://github.com/tcm151/dox/actions/runs/50880372835/job/157050099956) passed typechecks and the build on `a7e5520c`. The sequential server phase included migration and publication access coverage; its only reported failure was the post-alert cooldown fixture (Ticket 0037). The run stopped before browser checks and did not include the latest responsive edits.
- 2026-12-21: Wired the Classic Feed switch through settings, route availability, and the Personal Blog profile. Executable validation remains pending.
- 2026-12-21: Moved story images above supporting and Latest Stories headlines, tightened the masthead, and gave the archive a section divider and a four-column desktop grid.
- 2026-12-21: Grouped the latest visible stories into a responsive lead, supporting cards, and headline rail above the remaining story grid.
- 2026-12-21: Moved the sortable publication list to `/feed/publication` and added redirects from the previous landing routes when the Publication tab is enabled.
- 2026-12-21: Split the editorial homepage and story cards from their classic counterparts while retaining shared feed and preview rules.
- 2026-12-21: Wired the approved homepage setting and editorial view while keeping Classic Feed. Added server and browser assertions for both modes; builds, tests, migration execution, and browser checks remain pending.
- 2026-12-15: Ticket created.
