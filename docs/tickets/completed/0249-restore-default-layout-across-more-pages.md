# Ticket 0249: `Restore the Default Layout Across More Pages`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Restore the shared default layout on more user-facing routes so visitors can readily find the site footer and its About and Contact links. Prioritize feed browsing and custom-feed discovery while retaining specialized layouts where they serve a clear purpose.

## Requirements
- [x] Feed browsing routes and custom-feed discovery, saved-feed, and detail routes use the default layout where appropriate.
- [x] The standard footer and its navigation links are visible and reachable from the selected feed routes.
- [x] Routes that need a focused or centered layout retain their intended behavior, and selected layout changes have browser coverage.

## Tasks
- [x] Audit non-default layouts on user-facing browsing routes and identify which should use the default layout.
- [x] Restore the default layout on the selected feed and related browsing routes.
- [x] Add browser coverage for footer visibility and navigation on the affected routes, and check that specialized layouts remain unchanged.

## Notes
- Ticket 0248 changes publication-mode feed navigation; this ticket concerns layout and footer access, not route destinations.
- The default layout provides the About and Contact links; the simple layout does not render the footer.
- The feed builder remains on the simple layout because it is a focused editor.

## Relevant Files
- app/layouts/default.vue
- app/layouts/simple.vue
- app/components/navigation/SiteFooter.vue
- app/pages/feed.vue
- app/pages/feeds/[id].vue
- app/pages/feeds/discover.vue
- app/pages/feeds/saved.vue
- tests/parallel/feed-home.browser.test.ts
- tests/parallel/saved-feeds.browser.test.ts

## Progress Log
- 2026-12-16: Restored the default layout on the selected feed routes, centered feed content, removed artificial empty scroll before the footer, and passed focused feed and saved-feed browser tests.
- 2026-12-16: Started work; next step is to audit feed browsing routes.
- 2026-12-15: Ticket created.
