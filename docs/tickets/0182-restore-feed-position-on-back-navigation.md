# Ticket 0182: `Restore Feed Position On Back Navigation`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Trace feed history and pagination state across detail-route back navigation`

## Goal
Returning from a content detail page should restore the user's position in the originating feed instead of jumping to the top. Restoration must account for pagination so previously loaded content is available before the saved scroll position is applied.

## Requirements
- [ ] Using browser Back from a content detail page restores the originating feed's previous scroll position and visible item.
- [ ] If the saved position is beyond the first page, enough feed pages are restored or reloaded before applying the scroll position.
- [ ] Feed position and pagination state are scoped to the originating feed route and query so a different feed or query does not inherit stale state.
- [ ] Browser coverage verifies returning after loading additional pages and confirms a different feed or query does not restore an unrelated position.

## Tasks
- [ ] Trace browser history, feed pagination, and scroll restoration across feed and detail routes.
- [ ] Preserve the originating feed's pagination and scroll state, restoring the scroll position after its content is rendered.
- [ ] Add focused browser coverage for back navigation after loading additional pages and for switching to a different feed or query.
- [ ] Verify ordinary feed navigation and existing sort retention continue to work.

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
- 2026-12-04: Ticket created.
