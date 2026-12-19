# Ticket 0265: Fix Back Link Highlighting in Profile Tabs

## Status
- State: In Progress
- Priority: Medium
- Next: Verify Back navigation and tab selection in CI.

## Goal
Keep Back visually unselected in the account settings and Topic Tools tab strips so only the current section is highlighted.

## Requirements
- [ ] On account settings and Topic Tools pages, only the current section is highlighted. Back remains unselected even when its destination is a prefix of the current route.
- [ ] Back still takes the user to their public profile or the current topic, respectively.
- [ ] Regular tabs still highlight on their own nested pages. Query strings and fragments do not change which tab is selected.

## Tasks
- [ ] Verify the selection state for Back and the current tab on `/profile/preferences` and `/topic/:topic/tools/profile`.
- [x] Distinguish Back navigation links from section tabs in the shared selection logic without changing their destinations.
- [ ] Verify the new browser cases for both tab strips and regular tab selection on a nested page in CI.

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
- 2026-12-18: Excluded Back from selection and checked both destinations against the route middleware. Browser coverage for Back and nested tabs is pending CI.
- 2026-12-18: Ticket created.
