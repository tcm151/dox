# Ticket 0181: `Preserve Feed Position After Voting`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Trace feed refresh invalidation triggered by content votes`

## Goal
Voting on content in a feed should not refresh and reset the feed, lose the user's place, or replace its current ordering. Update the voted item's state while preserving the active feed view.

## Requirements
- [ ] Voting for or removing a vote from a feed item updates that item's displayed vote state and counts without refreshing the entire feed.
- [ ] The active sort, visible item order, loaded pages, and scroll position remain unchanged after voting.
- [ ] An explicit feed refresh or sort change still loads current results and applies the selected ordering.
- [ ] Browser coverage verifies that voting does not reset feed position or order.

## Tasks
- [ ] Trace how content vote mutations invalidate active feed datasources and update preview vote state.
- [ ] Update feed voting so it changes the affected item without resetting the feed's current view.
- [ ] Add browser regression coverage for voting and removing a vote while preserving order, pagination, and scroll position.
- [ ] Verify manual refresh and changing the sort still retrieve and display current results.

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
- 2026-12-04: Ticket created.
