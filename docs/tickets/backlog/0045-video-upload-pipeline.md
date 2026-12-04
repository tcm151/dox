# Ticket 0045: Video Upload Pipeline

## Status
- State: Deferred
- Priority: Medium
- Next: Implement the `Video` contract and schema from the decisions recorded in Ticket 0044.

## Dependencies
- [0044](0044-video-delivery-architecture.md): Upload processing needs the chosen video formats, delivery approach, and resource limits.

## Goal
Provide a secure, observable video upload pipeline that validates media, records ownership and cost, persists files, and supports staged publication without partial state.

## Requirements
- [ ] Shared types, schema, and migrations consistently define the Video publication fields and its reference to a generic media asset.
- [ ] Confirmed users can upload only supported video files within configured limits.
- [ ] Successful uploads remain private staged media, are owner-previewable, and can be played through an authenticated staged-media route before publication.
- [ ] Staged delivery enforces owner or privileged-role access and supports the byte ranges selected in Ticket 0044.
- [ ] Staged videos are excluded from public list, detail, feed, and CDN access until publication.
- [ ] Database, filesystem, token, thumbnail, and derived-metadata changes remain consistent on success and failure.
- [ ] Rate, size, duration, and processing limits return actionable errors and are covered by focused tests.

## Tasks
- [ ] Add the Video publication contract and media-asset reference, schemafull fields, permissions, computed fields, and migration behavior.
- [ ] Extend the shared media pipeline with the video-specific validation and processing strategy selected in Ticket 0044.
- [ ] Add authenticated upload handling with settings, trait, size, duration, and token checks.
- [ ] Implement byte-range delivery for staged video with owner or privileged-role authorization.
- [ ] Generate and persist required metadata and thumbnail assets.
- [ ] Add cancellation and orphan cleanup with atomic or compensating token and file behavior.
- [ ] Cover malformed media, unsupported codecs, oversized uploads, interrupted processing, insufficient tokens, and successful playback.

## Notes
- Video publications should reference generic media assets rather than duplicating file ownership, storage, refund, or cleanup state.
- Reuse the staged-media privacy and retryable cleanup patterns established by Tickets 0042 and 0043; keep video-specific validation, processing, and delivery decisions in this ticket and Ticket 0044.
- Extend the shared media utilities deliberately; video requires more than adding another `MediaType` switch branch.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/media.ts
- server/api/image/upload.ts
- server/api/audio/upload.ts
- server/middleware/protection.ts

## Progress Log
- 2026-12-03: Updated the upload scope to reuse generic staged media and Recording lifecycle invariants.
- 2026-09-28: Ticket created.