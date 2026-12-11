# Ticket 0058: User Awards and Saved Subscriptions

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Give user records the same award and save engagement fields as other voteable records. Let users award other users and save them as a distinct subscription state.

## Requirements
- [x] New and existing user records expose `positive`, `misleading`, `negative`, `awards`, and `saves` arrays.
- [x] Authenticated users can award another user with self-award, duplicate-award, and insufficient-token protections; the recipient receives the token credit and a notification linking to their profile.
- [x] Authenticated users can save and unsave another user, and the profile clearly reflects saved state and save count.
- [x] Integration coverage verifies user engagement defaults, award balance and notification behavior, and save/unsave access and state.

## Tasks
- [x] Update the shared user contract and fresh database schema; add a forward migration for existing databases.
- [x] Add authenticated user award, save, and unsave API routes with validation and appropriate idempotency.
- [x] Add profile controls and display for award/save actions and state.
- [x] Add focused integration tests for the user engagement behavior.

## Notes
Following currently affects inclusion in the authenticated following feed. Saved-user ranking is explicitly outside this ticket and is tracked in Ticket 0105.
- User and content award handlers transfer 64 tokens and create a notification. The notification schema accepts user contexts, and inbox context navigation opens the corresponding profile.
- Content-level save actions are separate from saved-user subscriptions and are tracked in Ticket 0080.
## Relevant Files
- shared/types/index.ts
- shared/utils/tokens.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/api/user/[id]/follow.ts
- server/api/award/[table]/[id].post.ts
- app/components/system/previews/UserPreview.vue
- app/utils/session.ts
- app/pages/inbox.vue
- tests/sequential/15-engagement.server.test.ts
- tests/parallel/award-workflow.browser.test.ts

## Progress Log
- 2026-12-07: Rebased user and content award transfers to 64 tokens under the updated economy baseline.
- 2026-11-14: Completed user award/save schema, routes, profile controls, and integration coverage. Deferred feed ranking was split into [Ticket 0105](../backlog/0105-saved-user-feed-ranking.md).
- 2026-10-24: Completed the user awards and saved-subscription schema, migration, routes, profile controls, and integration coverage. Saved-user ranking remains deferred pending explicit rules and feed integration.
- 2026-10-24: Ticket created.
