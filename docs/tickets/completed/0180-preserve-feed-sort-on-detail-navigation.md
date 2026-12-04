# Ticket 0180: `Preserve Feed Sort On Detail Navigation`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Keep the user's current feed sort selection when navigating from a feed to a detail page and returning, rather than resetting it to a default. The selection should remain a temporary browsing-session choice, separate from saved account preferences.

## Requirements
- [x] Returning from a content detail page restores the previously selected sort for the feed and applies it to the displayed results.
- [x] Feed sort selection remains consistent when navigating between feed and detail routes without a full reload.
- [x] Restoring a temporary feed sort does not change the user's saved default feed or comment sort preferences.
- [x] Focused browser tests cover changing the sort, opening a detail page, and returning to the feed.

## Tasks
- [x] Trace how sortable feeds initialize and retain sort state across detail navigation.
- [x] Implement session-level retention of the selected feed sort without changing account preference defaults.
- [x] Add browser regression coverage for feed-to-detail navigation and returning with the selected sort and results intact.
- [x] Verify existing feed default, explicit sort, and account preference behavior remains unchanged.

## Notes
- Ticket 0070 covers persisted account-level feed and comment sort defaults; this ticket concerns the temporary active feed selection during navigation.
- Keep each feed's selection behavior consistent with its existing sort choices and defaults, including the Hot default described in Ticket 0143.

## Relevant Files
- `app/utils/feedPreferences.ts`
- `app/utils/feedDatasource.ts`
- `app/components/lists/Feed.vue`
- `app/pages/feed/home.vue`
- `app/pages/post/[id].vue`
- `app/pages/link/[id].vue`
- `app/pages/gallery/[id].vue`
- `tests/parallel/feed.browser.test.ts`
- `tests/parallel/navigation.browser.test.ts`

## Progress Log
- 2026-12-04: Preserved temporary feed sorts by account and feed across client-side detail navigation without overriding saved preferences. Added navigation coverage; focused checks, the full test suite, typecheck, and production build passed.
- 2026-12-04: Ticket created.
