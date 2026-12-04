# Ticket 0044: Video Delivery Architecture

## Status
- State: Deferred
- Priority: Medium
- Next: Test representative video files against the generic media pipeline and current single-process deployment constraints.

## Goal
Choose and document a video ingestion and playback design that fits ClassicForum's deployment model before exposing uploads or committing to a record contract.

## Requirements
- [ ] Supported containers, codecs, maximum size, and validation strategy are documented.
- [ ] The project has an explicit store-as-is versus transcode decision with resource and dependency tradeoffs.
- [ ] Playback delivery defines byte-range, cache, content-type, and private or staged access behavior.
- [ ] The design separates shared `Content` publication fields from generic media-asset file lifecycle fields and identifies only video-specific metadata and processing state.
- [ ] Thumbnail, duration, dimensions, token cost, cleanup, and failure recovery responsibilities are assigned.
- [ ] The design identifies abuse controls and deployment requirements for CPU, disk, temporary storage, and request duration.
- [ ] Follow-up implementation tickets have confirmed contracts and no unresolved blocking decisions.

## Tasks
- [ ] Review the image and audio pipelines and the constraints of embedded and remote SurrealDB deployments.
- [ ] Evaluate browser-compatible input formats and whether an external media tool is acceptable for validation or transcoding.
- [ ] Prototype representative uploads and byte-range playback within configured Nitro limits.
- [ ] Define staged upload, publish, cancellation, orphan cleanup, and token-refund state transitions.
- [ ] Define the Video publication contract on shared `Content`, with a media-asset reference and only the video-specific fields needed by Tickets 0045 and 0046.
- [ ] Update architecture or operational documentation with the selected dependencies and resource assumptions.

## Notes
- Tickets 0042 and 0043 established the generic media-asset model and the Recording publication lifecycle. Reuse those boundaries: media assets own file and storage lifecycle data; Video publications use shared `Content` fields plus video-specific metadata and a media reference.
- Keep this as a bounded video-specific decision. Do not redesign the generic staging, ownership/refund, cleanup, and publication patterns already established for Recordings.
- The repository currently has only settings and an editor tab for video. There is no editor page, type, table, API, processor, or playback route.
- This is a bounded technical decision, not an open-ended implementation spike.

## Relevant Files
- docs/Architecture.md
- docs/Roadmap.md
- nuxt.config.ts
- package.json
- shared/types/index.ts
- server/utils/media.ts
- server/routes/cdn/audio/[fileName]/index.ts

## Progress Log
- 2026-12-03: Updated the video architecture scope to build on the completed generic media and Recording lifecycle.
- 2026-09-28: Ticket created.