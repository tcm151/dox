# Ticket 0248: Use a Publication Homepage Instead of Feed Subtabs

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the publication feed-navigation setting and its default behavior.`

## Goal
Let publication-mode sites replace the feed-subtab experience with a publication-first route structure. When enabled, the publication homepage is the site root and feed subtab pages are not used.

## Requirements
- [ ] An administrator can configure a publication setting that controls whether publication mode replaces feed-subtab navigation; its default preserves current behavior.
- [ ] When publication mode and the setting are enabled, `/` renders the publication homepage directly rather than redirecting through `/feed` or `/feed/home`.
- [ ] When enabled, `/feed` and its subtab pages are not available as navigation destinations and direct visits return to the publication homepage.
- [ ] When the setting is disabled, existing feed-subtab navigation and publication-home behavior remain unchanged.
- [ ] Existing installations receive a safe default through the schema and migration, and server/browser tests cover both navigation modes.

## Tasks
- [ ] Add and validate the publication feed-navigation setting, including its schema default and migration.
- [ ] Add the setting to the administrator settings UI.
- [ ] Route the site root to the publication homepage and bypass feed-subtab routes when the option is enabled.
- [ ] Add focused server and browser coverage for the setting, direct route entry, and unchanged behavior when disabled.
- [ ] Update directly related API or architecture documentation.

## Notes
- Ticket 0240 currently renders the publication homepage at `/feed/home` and routes `/feed` there when publication mode is enabled; this ticket adds an opt-in alternative.
- This changes page navigation, not the availability of feed APIs or content data.
- Ticket 0190 may expose this option through its publication-first setup profile after the setting is implemented.

## Relevant Files
- app/middleware/homePage.global.ts
- app/pages/feed.vue
- app/pages/feed/home.vue
- app/pages/admin/settings.vue
- app/components/lists/PublicationHome.vue
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/SettingsManager.ts
- shared/types/index.ts
- docs/API.md
- tests/sequential/18-settings.server.test.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts
- tests/parallel/feed-home.browser.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-12-15: Ticket created.
