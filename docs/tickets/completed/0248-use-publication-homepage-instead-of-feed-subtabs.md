# Ticket 0248: Add an Editorial Publication Homepage

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Give publication-mode sites an optional editorial homepage at the site root while keeping the tabbed Classic Feed available separately.

## Requirements
- [x] An administrator can configure `publications.home` and `publications.feed`. Publication mode requires at least one, and the Personal Blog setup profile enables only the editorial homepage.
- [x] When publication mode and the setting are enabled, `/` renders the masthead, a lead story, supporting cards, and a compact headline rail. Remaining stories appear in the paginated grid without duplicates. The highlights stack on phones in newest-first order.
- [x] With Classic Feed enabled, the homepage links to `/feed`, where configured tabs remain available. When it is disabled, feed pages are unavailable in publication mode. Outside publication mode, the switch does not affect feed navigation.
- [x] With publications and the Home feed enabled but the homepage option off, the Publication tab at `/feed/publication` replaces Home. Existing `/feed/home` bookmarks redirect there.
- [x] Existing installations receive the default through migration. Both views preserve paid-content redaction, visibility preferences, and private-site access.
- [x] The homepage has one primary heading. The newsletter panel explains that signup is unavailable and cannot accept submissions before signup ships.
- [x] Card metadata remains readable at phone, intermediate, and desktop widths.

## Tasks
- [x] Define the setting, schema default, migration, shared type, and request validation.
- [x] Add the setting to Admin Settings and wire the homepage and Classic Feed navigation.
- [x] Add an editorial layout that reuses publication feed data, paging, and preview access rules.
- [x] Add focused server and browser coverage for the setting, both navigation modes, and access boundaries.
- [x] Update the API and architecture documentation.
- [x] Keep the masthead as the single primary heading and the newsletter panel visible with disabled signup controls. Keep the existing signed-in alert bell.
- [x] Restore an accessible label for the older-story section and keep its story heading levels consistent. Update the browser assertions for the Feed link (including its absence when disabled), author byline, and membership indicator without weakening the paid-content or private-site checks.
- [x] Rerun the publication settings and browser regressions in CI.
- [x] Check the newsletter panel and highlights just below and above the 800px and 72rem publication container thresholds, plus at phone widths. Verify equal-height cards within each row, compact excerpts with and without images, no horizontal overflow, and readable date and membership metadata with long author names.

## Notes
- Ticket 0240 supplied the publication view previously embedded in `/feed/home`. It now has a dedicated feed page.
- Ticket 0258 can build on this opt-in homepage when adding a custom site homepage.
- This changes page navigation, not the availability of feed APIs or content data.
- Ticket 0190 supplies the Personal Blog setup profile.
- Ticket 0163 owns eventual newsletter signup. Ticket 0037 continues to cover signed-in post alerts separately.
- The compact card now reserves a 4rem square for images, which still use full-size URLs until Ticket 0036.
- For the final visual check, use a publication with a lead and a full set of highlights, including a long author name on a membership post and compact stories with and without images. Resize until the publication container itself crosses each threshold; viewport width alone does not determine the layout.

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
- 2026-12-22: User confirmed the manual homepage checks passed at phone widths and around both container thresholds, with acceptable card layout and readable metadata.
- 2026-12-22: Pipeline run 71 on `a87b311a` passed the homepage, navigation, and access regressions. Phone layouts and the 800px and 72rem container thresholds still need the manual check above.
- 2026-12-22: Source review confirmed the highlight breakpoints use the publication container and the newsletter form switches from stacked to inline independently at 600px. The rendered checks for row heights, overflow, and readable metadata remain open.
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the publication settings and access checks and all 56 sequential browser tests. The homepage test passed the masthead, disabled signup, paid-preview, feed availability, and private-site redirect checks. Responsive layout and metadata readability still need a rendered check.
- 2026-12-22: Pipeline run 61 reached the private-homepage check and redirected to `/access?returnTo=/`. Updated the browser assertion to require the access route and decoded homepage return path rather than one URL-encoding form. Runs 62 and 63 stopped earlier at the duplicate heading; both fixes await CI.
- 2026-12-22: Made both highlight breakpoints follow the publication container. Kept the shared card padding on phones and allowed long bylines to truncate while the date and membership badge can wrap instead of being clipped. Rendered viewport checks remain open.
- 2026-12-22: Kept the newsletter panel with a distinct heading and disabled controls, and made it stack without a fixed minimum width. Restored the author link and labelled Latest Stories region, bounded long bylines, and updated the homepage browser assertions. CI and viewport validation are pending.
- 2026-12-22: Reviewed `69ab3b41` and `f36478c2`: adjusted the highlight columns and masthead, added excerpts and smaller byline tags to compact cards, and added an unwired Subscribe panel. The panel repeats the masthead heading and sets a 30rem minimum on its input row. Non-wrapping author tags can also crowd out date and membership metadata in narrow cards.
- 2026-12-22: Pipeline runs 62 and 63 reached the homepage browser test. Run 63 passed typechecks and the build; the browser case verified the Publication tab and bookmarked Home redirect before failing on two headings with the publication name. It did not reach the later homepage assertions, several of which still expect the old markup.
- 2026-12-21: Pipeline run 60 passed typechecks and the build on `a7e5520c`. The sequential server phase included migration and publication access coverage; its only reported failure was the post-alert cooldown fixture (Ticket 0037). The run stopped before browser checks and did not include the latest responsive edits.
- 2026-12-21: Wired the Classic Feed switch through settings, route availability, and the Personal Blog profile. Executable validation remains pending.
- 2026-12-21: Moved story images above supporting and Latest Stories headlines, tightened the masthead, and gave the archive a section divider and a four-column desktop grid.
- 2026-12-21: Grouped the latest visible stories into a responsive lead, supporting cards, and headline rail above the remaining story grid.
- 2026-12-21: Moved the sortable publication list to `/feed/publication` and added redirects from the previous landing routes when the Publication tab is enabled.
- 2026-12-21: Split the editorial homepage and story cards from their classic counterparts while retaining shared feed and preview rules.
- 2026-12-21: Wired the approved homepage setting and editorial view while keeping Classic Feed. Added server and browser assertions for both modes; builds, tests, migration execution, and browser checks remain pending.
- 2026-12-15: Ticket created.
