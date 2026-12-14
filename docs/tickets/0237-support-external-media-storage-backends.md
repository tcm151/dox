# Ticket 0237: Support External Media Storage Backends

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define the supported backend, delivery model, runtime configuration, and migration approach.

## Goal
Allow deployments that outgrow instance-local media storage to use shared external object storage while retaining the current filesystem option. Keep upload, delivery, access control, and cleanup behavior consistent across backends.

## Requirements
- [ ] Operators can select local filesystem storage or at least one external object-storage backend, such as Amazon S3 or an S3-compatible service, at runtime without rebuilding the application.
- [ ] Storage credentials remain server-only, and incomplete or invalid backend configuration produces an explicit, actionable error.
- [ ] Image and audio upload, retrieval, staged-media access, deletion, refunds, and cleanup work with each supported backend without changing existing API contracts or access rules.
- [ ] Existing local media has a documented, verifiable migration path to external storage that preserves media references and can safely resume after interruption.
- [ ] Focused tests cover backend configuration, successful storage and retrieval, failures, and cleanup; operator documentation covers setup and required permissions.

## Tasks
- [ ] Decide the storage interface, external provider, delivery model, runtime settings, failure handling, and migration strategy.
- [ ] Keep local filesystem storage as a supported backend and implement the selected external object-storage adapter.
- [ ] Route uploads, CDN delivery, staged-media handling, deletion, and scheduled cleanup through the backend interface.
- [ ] Implement and validate the migration path for existing media files.
- [ ] Add isolated backend tests and document deployment configuration, credentials, permissions, and migration steps.

## Notes
- Build on the generic media lifecycle and runtime configuration established by Tickets 0042, 0043, and 0051.
- Keep the storage abstraction provider-neutral where practical; do not make video-specific processing or byte-range decisions here.
- Tickets 0044 and 0045 may use this capability for video delivery and upload, but their deferred video-specific design and implementation remain separate.

## Relevant Files
- server/utils/media.ts
- server/utils/mediaCleanup.ts
- server/utils/repos/MediaManager.ts
- server/routes/cdn/audio/[fileName]/index.ts
- server/routes/cdn/image/[id]/index.ts
- server/plugins/01.startup.server.ts
- nuxt.config.ts
- shared/types/index.ts
- docs/Architecture.md
- docs/Quickstart.md
- docs/.env.example
- tests/parallel/media.server.test.ts
- tests/sequential/10-media.server.test.ts

## Progress Log
- 2026-12-14: Ticket created.
