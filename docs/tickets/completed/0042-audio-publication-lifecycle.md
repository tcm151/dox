# Ticket 0042: Audio Publication Lifecycle

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Deliver the self-hosted audio publication flow using shared media assets and Recording publications, with private staging, reliable refunds, and file cleanup.

## Requirements
- [x] Audio uploads use schemafull media assets and published Recordings aligned with shared types and the migration.
- [x] Successful uploads remain private until the owner publishes valid metadata and at least one topic.
- [x] The Recording editor can publish its uploaded file and navigate to the canonical Recording route.
- [x] Disabled uploads, invalid media, insufficient tokens, and invalid publication payloads fail without leaving inconsistent state.
- [x] Owners can remove abandoned staged uploads for a token refund, with files queued for cleanup.

## Tasks
- [x] Define shared media-asset and Recording publication contracts, including visibility and staging behavior.
- [x] Define media and Recording schemas, constraints, computed fields, permissions, and the migration that preserves image records and references.
- [x] Align audio validation and token charging with the configured upload limit.
- [x] Add an authenticated publication operation for Recording metadata, topics, and visibility.
- [x] Connect `/editor/recording` to upload, publication success/failure, retry, removal, and navigation states.
- [x] Cover upload, publish/retry, staged removal, token accounting, and disabled settings.

## Notes
- The generic media asset owns shared file and storage lifecycle data; the Recording owns audio publication metadata, visibility, and engagement.
- Migration `2026.7.0` creates the shared media model, preserves valid image assets and references, and adds the Recording publication schema. Compatibility migration `2026.6.9` removes dangling image references before conversion; see Ticket 0192.
- Staged audio is private and owner-previewable. The owner can remove it through the media deletion route for a refund; file cleanup is queued for processing.
- Draft support remains out of scope per completed Ticket 0011.
- Self-hosted podcast episodes depend on this upload and storage lifecycle; podcast show metadata and RSS syndication are tracked separately in Ticket 0162.

## Relevant Files
- app/pages/editor/recording.vue
- app/utils/media.ts
- shared/types/index.ts
- shared/types/requests.ts
- server/api/image/upload.ts
- server/api/gallery/publish.ts
- server/api/audio/upload.ts
- server/api/recording/publish.ts
- server/api/media/[id]/delete.ts
- server/assets/schema.surql
- server/assets/migrations/2026.7.0.surql
- server/utils/media.ts
- server/utils/mediaCleanup.ts
- tests/sequential/11-media.server.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-04: Clarified that the 2026.6.9 compatibility migration removes dangling references before 2026.7.0 while preserving valid images.
- 2026-12-03: Completed the generic media and Recording publication lifecycle, including migration, staged-media privacy/refunds, editor flow, and focused coverage; `yarn test` passed (366/366), `yarn typecheck`, and `yarn build` passed.
- 2026-12-03: Resumed work with the decision to consolidate uploaded images and audio into a generic media table; schema and image migration contract are next.
- 2026-12-01: Returned to Planned to resume the Phase C4 audio-publishing work.
- 2026-11-30: Clarified that podcast episodes should use ClassicForum's self-hosted audio lifecycle; RSS distribution is a follow-up to the published-audio workflow.
- 2026-09-28: Ticket created.
