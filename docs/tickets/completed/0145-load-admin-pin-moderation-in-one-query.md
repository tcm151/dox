# Ticket 0145: Load Admin Pin Moderation in One Query

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Have all pin-list routes return pins and their moderation controls without a separate follow-up query.

## Requirements
- [x] The admin, public feed, and topic pin lists project moderation data in their existing database query.
- [x] Pinned threads and galleries with a matching moderation record still return its `locked` and `slowed` fields under `item.moderation`.
- [x] Pins without a matching control and pins of other content types keep their existing response, including post preview truncation.
- [x] Admin-only and topic-scoped authorization, public visibility, and pin filtering remain unchanged.

## Tasks
- [x] Project moderation fields in the existing query for admin, public feed, and topic pin lists, preserving their `Pin[]` responses.
- [x] Remove all `attachPinModeration` imports and calls, then delete the unused helper.
- [x] Add focused API coverage across all pin-list routes for moderated threads and galleries, pins without controls, and unchanged post previews.

## Notes
- Admin pin post content remains truncated at 1,024 characters.
- Scope is limited to listing pins across admin, public feed, and topic views; pin mutations remain out of scope.

## Relevant Files
- server/api/admin/pin/index.ts
- server/api/feed/pinned.ts
- server/api/topic/[topic]/pins/index.ts
- server/api/topic/[topic]/pins/manage.ts
- server/utils/pinModeration.ts
- tests/parallel/posts.server.test.ts

## Progress Log
- 2026-11-29: Removed the moderation helper from all pin-list routes and deleted it. Focused API coverage and TypeScript typecheck passed.
- 2026-11-29: The admin pin query now projects moderation fields with pin items. Focused API coverage and TypeScript typecheck passed.
- 2026-11-23: Ticket created.
