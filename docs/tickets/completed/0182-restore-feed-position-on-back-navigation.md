# Ticket 0182: `Restore Feed Position On Back Navigation`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Returning from a content detail page should restore the user's position in the originating feed instead of jumping to the top. Restoration must account for pagination so previously loaded content is available before the saved scroll position is applied.

## Requirements
- [x] Using browser Back from a content detail page restores the originating feed's previous scroll position and visible item.
- [x] If the saved position is beyond the first page, enough feed pages are restored or reloaded before applying the scroll position.
- [x] Feed position and pagination state are scoped to the originating feed route and query so a different feed or query does not inherit stale state.
- [x] Browser coverage verifies returning after loading additional pages and confirms a different feed or query does not restore an unrelated position.

## Tasks
- [x] Trace browser history, feed pagination, and scroll restoration across feed and detail routes.
- [x] Preserve the originating feed's pagination and scroll state, restoring the scroll position after its content is rendered.
- [x] Add focused browser coverage for back navigation after loading additional pages and for switching to a different feed or query.
- [x] Verify ordinary feed navigation and existing sort retention continue to work.

## Notes
- Ticket 0180 covers retaining the selected sort when navigating between feeds and detail pages.
- Ticket 0181 covers preserving feed position and loaded pages after voting; this ticket covers returning from a detail page.
- Scope is browser-history Back navigation to the originating feed, not a fresh visit to a feed route.

## Relevant Files
- `app/components/lists/Feed.vue`
- `app/utils/feedDatasource.ts`
- `app/pages/feed/`
- `app/pages/post/[id].vue`
- `app/pages/link/[id].vue`
- `app/pages/thread/[id].vue`
- `app/pages/gallery/[id].vue`
- `tests/parallel/navigation.browser.test.ts`
- `tests/parallel/feed.browser.test.ts`

## Progress Log
- 2026-12-06: Completed the user-scoped `useNuxtData` feed-page cache and post-render scroll restoration, with coverage for pagination, query isolation, feed switching, and logout. `yarn.cmd typecheck`, `yarn.cmd test --sequential` (137/137), `yarn.cmd test --file feed.browser.test.ts` (20/20), and `yarn.cmd test --file navigation.browser.test.ts` (24/24) passed; cleaned retained test output.
- 2026-12-06: Started the feed datasource cache and scroll-restoration implementation. Added sequential browser coverage for returning after loading another page and for query-scoped feed state; validation is pending.
- 2026-12-04: Ticket created.
