# Ticket 0251: Add Browser Not Found Recovery

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Give visitors a way home from a missing page. Make `/search` a shortcut to the Search feed and keep API errors in JSON.

## Requirements
- [x] An unknown page returns HTTP 404 with a styled, readable Nuxt page and a working Home link, even when opened directly with no browser history. In-app navigation to a missing page also offers recovery.
- [x] The error page does not expose stack traces or raw server error details.
- [x] `/search` redirects to `/feed/search` when Search is enabled, preserving supported query parameters. If Search is disabled, `/search` shows the same 404 page with a Home link.
- [x] API errors retain their existing HTTP statuses and JSON response contracts.

## Tasks
- [x] Trace browser 404 handling through Nuxt and Nitro and reuse the existing error page where possible.
- [x] Add a Home link and make the Search shortcut respect the existing feed availability rules.
- [x] Verify direct and in-app navigation, Search enabled and disabled, and an API 404.

## Notes
- The raw JSON at `/search` was reported on the public example deployment. The previous custom Nitro handler replaced Nuxt's HTML renderer; it now runs before that renderer and keeps API errors in Nitro's JSON format.
- The standalone error page uses the shared default palette because it renders without the app shell that applies custom colors.

## Relevant Files
- app/assets/scss/_colors.scss
- app/error.vue
- app/pages/search.vue
- app/pages/feed/search.vue
- nuxt.config.ts
- server/plugins/errorHandler.ts
- tests/parallel/account-email.browser.test.ts
- tests/parallel/navigation.browser.test.ts
- tests/parallel/logging.server.test.ts
- tests/sequential/26-feed-settings.browser.test.ts

## Progress Log
- 2026-12-17: The user reported the full suite and typecheck passing. The regressions cover Home recovery, enabled and disabled Search, and JSON for API 404s.
- 2026-12-17: Updated the signed-out account test to expect the new "Page Not Found" heading. Browser verification is pending.
- 2026-12-17: Added the missing button color defaults for standalone error pages. Browser verification is pending.
- 2026-12-17: Removed the Search link from the error page. Kept the Home link and the `/search` shortcut.
- 2026-12-17: Restored Nuxt's error page, added recovery links and the Search shortcut, and added tests. The tests have not run.
- 2026-12-17: Ticket created.
