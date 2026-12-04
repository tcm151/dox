# Ticket 0146: Consolidate Shared Content and Request Types

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Define a reusable `Content` interface for code that handles multiple content kinds, organize shared declarations consistently, and give reusable API request interfaces their own file.

## Requirements
- [x] A shared `Content` interface captures the common record, vote, author, and time contract extended by `Post`, `Thread`, `Gallery`, `Link`, `Comment`, and `Audio`. Consumers that accept a narrower set keep their narrower types.
- [x] Shared declarations are grouped by purpose with consistent names and related declarations kept together.
- [x] Reusable API request interfaces live in a dedicated file under `shared/types`; one-off single-field request bodies stay inline.
- [x] Updated client and server imports type-check without new casts or changes to API payloads, response shapes, or runtime validation.

## Tasks
- [x] Define `Content` as a shared base interface and use it in generic consumers, including `Audio` where it supports the same generic actions.
- [x] Group related declarations and align naming while preserving existing domain and projection boundaries.
- [x] Move reusable request interfaces, including post, thread, and draft requests, into the dedicated file and update their imports.
- [x] Run the TypeScript check and verify that the affected API contracts are unchanged.

## Notes
- Distinguish request payloads from persisted workflow records: `ModerationRequest` is a record, not an API request body.
- The newly introduced authenticated `Profile` projection is distinct from the stored/public `User` shape. Preserve that boundary while reorganizing declarations.
- Preserve the shared mutation contracts established in Ticket 0119. This ticket changes where they live, not what the endpoints accept.
- Audio is a planned core publishing type under Tickets 0042 and 0043; include it in generic content contracts without forcing it into narrower API unions.
- `Content` represents publishable records, not uploaded file assets. The selected generic media-asset boundary and pending schema/migration decisions are recorded in Architecture, Section 7, and Tickets 0042 and 0044.

## Relevant Files
- shared/types/index.ts
- app/components/system/ExtraOptions.vue
- server/api/post/add.ts
- server/api/thread/add.ts
- server/api/profile/drafts/add.ts
- server/api/profile/drafts/[id]/update.ts

## Progress Log
- 2026-12-03: Changed Content from a closed union to a shared base interface extended by publishable content records.
- 2026-12-03: Completed the shared content and request contract refactor and recorded the generic media-asset direction.
- 2026-11-23: Ticket created.
