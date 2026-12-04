# Ticket 0181: `Preserve Feed Position After Voting`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Voting on content in a feed should not refresh and reset the feed, lose the user's place, or replace its current ordering. Update the voted item's state while preserving the active feed view.

## Requirements
- [x] Voting for or removing a vote from a feed item updates that item's displayed vote state and counts without refreshing the entire feed.
- [x] The active sort, visible item order, loaded pages, and scroll position remain unchanged after voting.
- [x] An explicit feed refresh or sort change still loads current results and applies the selected ordering.
- [x] Browser coverage verifies that voting does not reset feed position or order.

## Tasks
- [x] Trace how content vote mutations invalidate active feed datasources and update preview vote state.
- [x] Update feed voting so it changes the affected item without resetting the feed's current view.
- [x] Add browser regression coverage for voting and removing a vote while preserving order, pagination, and scroll position.
- [x] Verify manual refresh and changing the sort still retrieve and display current results.

## Notes
- This concerns votes on content displayed in a feed, not voting on saved Feed definitions in Ticket 0167.
- Ticket 0180 separately covers retaining the selected sort when returning from a detail page; this ticket covers preserving the current feed view after voting.

## Relevant Files
- `app/utils/data.ts`
- `app/utils/engagement.ts`
- `app/components/system/tags/Votes.vue`
- `app/components/lists/Feed.vue`
- `tests/parallel/feed.browser.test.ts`

## Progress Log
- 2026-12-04: Content votes now update feed items without triggering broad feed invalidation; saves and unsaves still refresh feeds. Added browser and freshness coverage, including pagination, scroll, manual refresh, and sort changes. Full test suite, typecheck, and production build passed.
- 2026-12-04: Ticket created.
