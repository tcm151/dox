# Ticket 0156: Centralized Localization Support

## Status
- State: Planned
- Priority: Low
- Next: Choose catalog tooling and define the navigation and account preferences pilot keys.

## Goal
Build a shared lookup for app-written text using stable message keys. Start with English and a small pilot, so a second language can be added without rewriting those components.

## Requirements
- [ ] A central lookup resolves stable keys from locale catalogs and supports named interpolation and pluralization without assembling sentences from fragments.
- [ ] The administrator-selected site language applies to guests and members. If it is unset or unsupported, use English. A missing translation falls back to the English message; a key missing from English is reported as an error.
- [ ] The server render and initial client render agree on the locale and set the document language. Existing URLs do not change.
- [ ] The first release ships only English. Primary navigation and account preferences use the catalog, including accessible labels. A test-only second catalog verifies locale selection, pluralization, and key fallback.

## Tasks
- [ ] Choose the catalog tooling and stable key names. Verify that catalog keys and interpolation parameters match the English source.
- [ ] Resolve the locale from app settings and share that value with the initial client render. Expose a site language selector when more than one production locale is available.
- [ ] Move the pilot copy into the English catalog. Test fallback, locale agreement on initial render, and unchanged routes.

## Notes
- No browser detection or per-account language override in this ticket.
- The pilot does not translate member-authored content, stored notifications, emails, or API errors. Additional UI areas and production languages can follow separately.

## Relevant Files
- app/app.vue
- app/components/system/Navbar.client.vue
- app/pages/admin/settings.vue
- app/pages/profile/preferences.vue
- app/utils/settings.ts
- nuxt.config.ts
- shared/types/index.ts
- tests/parallel/profile-preferences.browser.test.ts

## Progress Log
- 2026-12-18: Agreed on an English-only pilot and an administrator-selected site language with English fallback.
- 2026-11-30: Ticket created.
