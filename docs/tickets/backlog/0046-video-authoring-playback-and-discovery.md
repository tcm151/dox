# Ticket 0046: Video Authoring, Playback, and Discovery

## Status
- State: Deferred
- Priority: Medium
- Next: Sketch the video editor payload and publication transition on top of Ticket 0045's staged upload contract.

## Dependencies
- [0044](0044-video-delivery-architecture.md): Authoring and playback must follow the selected video delivery architecture.
- [0045](0045-video-upload-pipeline.md): The editor and player need staged uploads, file delivery, and publication transitions.

## Goal
Complete the user-facing Video workflow through the shared content lifecycle: authoring, canonical playback, feeds, threaded discussion, and owner/moderator actions.

## Requirements
- [ ] The video editor supports staged upload, shared `Content` metadata, preview, publish, retry, and cancellation states.
- [ ] Each Video publication references its media asset and uses shared content contracts rather than duplicating common publication or file-lifecycle fields.
- [ ] Published Video has a canonical responsive detail page with accessible playback, shared metadata, and threaded comments through `CommentSection`.
- [ ] Public videos render through a metadata/poster preview without starting playback, and appear only in enabled, viewer-filtered feed surfaces.
- [ ] Staged or disabled video is excluded from public APIs, feeds, and CDN access.
- [ ] Applicable shared content actions and moderation flows preserve authorization, while owner/moderator actions keep records, media files, thumbnails, and tokens consistent.
- [ ] Deleting a Video with discussion retains the comments while redacting the publication and cleaning its media according to the shared content lifecycle.

## Tasks
- [ ] Add the missing `/editor/video` page using `EditorFrame` and the staged upload API.
- [ ] Add authenticated publication validation with typed request contracts for shared `Content` metadata and the Video media reference.
- [ ] Build the canonical detail page with playback and fallback states, a metadata/poster-only preview, and shared threaded comments.
- [ ] Register Video with `MultiPreview` and all applicable enabled feed surfaces, including aggregate, topic, following, user, and dedicated feeds.
- [ ] Add applicable shared action parity, reporting/moderation, and delete/archive cleanup behavior.
- [ ] Validate keyboard operation, responsive sizing, interrupted playback, missing derivatives, comment retention, and mixed-feed rendering.

## Notes
- Tickets 0042 and 0043 establish the generic media-asset and Recording lifecycle patterns. Use shared `Content` for publication metadata and a media-asset reference for the hosted video file.
- Hosted Video playback is separate from external YouTube and Streamable embeds in link previews, which are tracked in Ticket 0136.
- Draft persistence for additional editor types is tracked separately in Ticket 0151; this ticket covers publishing and playback.

## Relevant Files
- app/pages/editor.vue
- app/pages/editor/components/EditorFrame.vue
- app/components/system/MediaUploader.vue
- app/components/system/previews/MultiPreview.vue
- app/utils/media.ts
- server/api/feed/popular.ts
- shared/types/index.ts

## Progress Log
- 2026-12-03: Updated the Video authoring and discovery scope to follow the shared Content and Recording lifecycle.
- 2026-09-28: Ticket created.