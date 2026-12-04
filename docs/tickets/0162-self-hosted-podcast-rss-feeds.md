# Ticket 0162: Self-Hosted Podcast RSS Feeds

## Status
- State: Planned
- Priority: Medium
- Next: Define podcast show ownership, feed scope, and episode metadata.

## Goal
Let a community publish podcast episodes hosted by the ClassicForum instance and distribute them through podcast-compatible RSS feeds.

## Requirements
- [ ] Define whether a podcast show and feed are instance-, user-, or topic-scoped, and who can manage show metadata.
- [ ] Published audio episodes can be assigned to a show and include the metadata required by podcast clients.
- [ ] Each show exposes a valid RSS feed with stable episode identifiers and enclosure URLs served by the self-hosted instance.
- [ ] Private, staged, deleted, or otherwise unavailable audio is excluded from public feed output.
- [ ] Episode removal and media lifecycle changes keep feed items and enclosure URLs consistent.

## Tasks
- [ ] Define show ownership, required channel metadata, episode metadata, and feed update behavior.
- [ ] Extend the audio publication model to associate published episodes with shows.
- [ ] Generate a public podcast RSS feed with safe XML encoding, stable enclosures, and appropriate response headers.
- [ ] Ensure episode files remain on the configured ClassicForum media storage and support reliable podcast-client downloads.
- [ ] Add focused coverage for feed validity, episode visibility, media URLs, and deletion or availability changes.
- [ ] Document storage, bandwidth, backup, and retention considerations for operators hosting podcast media.

## Notes
- Ticket 0043 completed the generic audio detail, playback, feed integration, and media lifecycle; this ticket adds podcast show metadata and syndication.
- The publication foundation uses shared media assets and Recording records. Podcast show and RSS implementation has not started and is now unblocked.
- Self-hosting means the ClassicForum instance stores and serves episode files; the feature must not require an external media host.
- This ticket is for podcast feeds, not generic RSS feeds for all forum posts.

## Relevant Files
- app/pages/editor/recording.vue
- shared/types/index.ts
- shared/types/requests.ts
- server/api/audio/upload.ts
- server/api/recording/publish.ts
- server/routes/cdn/audio/[fileName]/index.ts
- server/assets/schema.surql
- server/assets/migrations/2026.7.0.surql
- docs/Architecture.md
- docs/Roadmap.md

## Progress Log
- 2026-12-03: Ticket 0043 completed, unblocking podcast show and RSS work.
- 2026-12-03: Updated prerequisite context after the media and Recording publication foundation was completed under Ticket 0042; podcast show/RSS work remains planned behind Ticket 0043.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-30: Ticket created.
