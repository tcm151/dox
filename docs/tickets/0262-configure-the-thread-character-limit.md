# Ticket 0262: Configure the Thread Character Limit

## Status
- State: Planned
- Priority: Medium
- Next: Confirm how edits should handle existing threads that exceed a lowered limit.

## Goal
Let administrators set the maximum length of thread content for their site in Admin Settings.

## Requirements
- [ ] Admin Settings accepts and persists a whole-number limit from 256 through 2,048 characters, inclusive. Invalid values are rejected, and installations without a saved limit keep the current 512-character maximum.
- [ ] Creating, replying to, quoting, and editing threads use the configured maximum and retain the existing four-character minimum. Content at the maximum is accepted; content one character over receives a clear validation error.
- [ ] Thread editors show the effective limit and use the same character-counting rules as the server.
- [ ] Lowering the limit does not truncate, hide, or rewrite existing threads. Existing over-limit content remains readable.

## Tasks
- [ ] Define how the limit is stored and how edits to existing over-limit content behave after an administrator lowers it.
- [ ] Add the Admin Settings control, validation, and migration. Update the database constraint so limits above 512 can take effect.
- [ ] Use the saved limit in thread submission routes and editors, including replies, quotes, and inline edits.
- [ ] Test the settings bounds, the default on upgrade, and submissions at and over the configured limit. Document the setting and its effect on existing content.

## Notes
- This setting applies to thread bodies, not posts, post comments, or quoted source content.
- Ticket 0121 established the existing thread edit validation and four-character minimum.

## Relevant Files
- app/pages/admin/settings.vue
- app/pages/editor/thread.vue
- app/pages/thread/[id].vue
- app/pages/thread/components/ThreadReply.vue
- server/api/thread/
- server/utils/repos/SettingsManager.ts
- server/utils/repos/ThreadManager.ts
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/index.ts
- tests/parallel/editing-validation.server.test.ts
- docs/API.md

## Progress Log
- 2026-12-18: Ticket created.
