# Ticket 0265: Fix Back Link Highlighting in Profile Tabs

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Keep Back visually unselected in the account settings and Topic Tools tab strips so only the current section is highlighted.

## Requirements
- [x] On account settings and Topic Tools pages, only the current section is highlighted. Back remains unselected even when its destination is a prefix of the current route.
- [x] Back still takes the user to their public profile or the current topic, respectively.
- [x] Regular tabs still highlight on their own nested pages. Query strings and fragments do not change which tab is selected.

## Tasks
- [x] Verify the selection state for Back and the current tab on `/profile/preferences` and `/topic/:topic/tools/profile`.
- [x] Distinguish Back navigation links from section tabs in the shared selection logic without changing their destinations.
- [x] Verify the new browser cases for both tab strips and regular tab selection on a nested page in CI.

## Notes
- The previous URL-prefix check selected Back because `/profile` and `/topic/:topic` also prefix their settings routes. Regular tabs now match exact paths or nested paths at a segment boundary.
- Preserve the compact tab layout from Ticket 0150.

## Relevant Files
- app/components/navigation/PagedTabstrip.client.vue
- app/utils/tabs.ts
- app/pages/profile.vue
- app/pages/topic/[topic]/tools.vue
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-12-21: [Pipeline run 56](https://github.com/tcm151/dox/actions/runs/50525321872/job/155899561346) passed on `ad471ca8`. The enabled browser cases verified Back's unselected state and both destinations, selection with query strings and fragments, and the Products tab on its nested editor.
- 2026-12-18: Excluded Back from selection and checked both destinations against the route middleware. Browser coverage for Back and nested tabs is pending CI.
- 2026-12-18: Ticket created.
