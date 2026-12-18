# Ticket 0265: Fix Back Link Highlighting in Profile Tabs

## Status
- State: Planned
- Priority: Medium
- Next: Reproduce the double highlight in Account Preferences and Topic Tools.

## Goal
Keep Back visually unselected in the account settings and Topic Tools tab strips so only the current section is highlighted.

## Requirements
- [ ] On account settings and Topic Tools pages, only the current section is highlighted. Back remains unselected even when its destination is a prefix of the current route.
- [ ] Back still takes the user to their public profile or the current topic, respectively.
- [ ] Regular tabs still highlight on their own nested pages. Query strings and fragments do not change which tab is selected.

## Tasks
- [ ] Verify the selection state for Back and the current tab on `/profile/preferences` and `/topic/:topic/tools/profile`.
- [ ] Distinguish Back navigation links from section tabs in the shared selection logic without changing their destinations.
- [ ] Add browser regression coverage for both tab strips and verify that a regular tab remains selected on a nested page.

## Notes
- `PagedTabstrip` selects links by URL prefix. The Back destinations `/profile` and `/topic/:topic` also prefix the routes for their section tabs.
- Preserve the compact tab layout from Ticket 0150.

## Relevant Files
- app/components/navigation/PagedTabstrip.client.vue
- app/pages/profile.vue
- app/pages/topic/[topic]/tools.vue
- tests/parallel/navigation.browser.test.ts
- tests/parallel/profile-preferences.browser.test.ts

## Progress Log
- 2026-12-18: Ticket created.
