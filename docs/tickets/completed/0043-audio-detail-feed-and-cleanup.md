# Ticket 0043: Audio Detail, Feed, and Cleanup

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Make published audio playable and discoverable while providing complete owner and moderator lifecycle behavior for both database records and stored files.

## Requirements
- [x] Published audio has a canonical detail page with an accessible player, metadata, topics, author, and engagement actions.
- [x] Public audio renders through `MultiPreview` and appears only in enabled feed surfaces.
- [x] Private staged audio is not returned by public list, detail, feed, or CDN requests.
- [x] Authorized deletion removes both the record and file with correct token accounting and recoverable failure behavior.
- [x] Missing files and unsupported playback states produce clear non-destructive errors.
- [x] Audio reports can be reviewed globally by admins; removal quarantines audio, restricts non-active playback, and the owner can appeal.
- [x] Recording detail pages support threaded comments; deleting a commented Recording redacts it while retaining its discussion and refunding/cleaning its audio.

## Tasks
- [x] Add a public audio detail query and tighten the existing list query around publication visibility.
- [x] Complete the Recording detail page with publication metadata and playback states.
- [x] Match Recording detail layout to the shared content and comment page structure.
- [x] Build a metadata-only `RecordingPreview` and render published recordings in the dedicated feed.
- [x] Register `RecordingPreview` with `MultiPreview`.
- [x] Include Recordings in aggregate discovery and topic feeds after the schema review.
- [x] Add owner/admin deletion using the atomic media cleanup pattern established by Ticket 0001.
- [x] Wire Recording Edit, Delete, Award, Save, Archive/Unarchive, and Tags through ExtraOptions; keep Report/Lock, defer Pin behind schema review, and omit Slow Mode without a discussion thread.
- [x] Wire generic Audio reporting and moderation after verifying authorization and schema assumptions.
- [x] Add threaded comments to Recording detail and preserve commented pages during deletion.
- [x] Verify and add Audio voting if supported by its intended model and authorization.
- [x] Validate byte-range streaming behavior required for reliable browser audio playback.
- [x] Cover the remaining audio privacy, deletion-failure, mixed-feed, missing-file, and playback-fallback cases.
  - [x] Verify that staged audio is private to the public and previewable by its owner.
  - [x] Verify staged-media exclusion across public list, detail, and feed surfaces.
  - [x] Cover recoverable deletion failure and mixed-feed filtering.
  - [x] Cover missing-file responses and a clear detail-player fallback.
- [x] Cover Audio report removal, owner appeal, notifications, and public visibility in the sequential lifecycle suite.

## Notes
- The public audio list returns active records only. The detail API includes lifecycle status; non-active playback is restricted to admins in the detail page and CDN route.
- The Recording detail page uses native audio controls with metadata preload against the audio CDN; byte-range streaming supports seeking, missing files return `404`, and playback errors leave the Recording and its discussion available.
- The shared discover source and topic feed route include active Recordings after migration `2026.7.0`; mixed-feed coverage verifies their inclusion in aggregate, followed, topic, and user feeds.
- Recording voting uses the shared `Votes` component in `ContentMetadata`; positive vote persistence is covered by the lifecycle tests.
- Recording deletion removes and refunds its media in the same transaction and creates a retryable `mediaTrash` entry. With comments, it redacts and retains the Recording page and discussion; without comments, it deletes the publication. Pin remains schema-gated; Slow Mode does not apply to recordings.
- Podcast show metadata and RSS syndication for self-hosted episode enclosures are tracked separately in Ticket 0162.

## Relevant Files

- app/components/system/ExtraOptions.vue
- app/components/system/previews/MultiPreview.vue
- app/components/system/previews/RecordingPreview.vue
- app/pages/feed/recordings.vue
- app/pages/recording/[id].vue
- app/pages/post/components/CommentSection.vue
- app/components/system/previews/CommentPreview.vue
- server/api/recording/index.ts
- server/api/recording/publish.ts
- server/api/recording/[id]/index.ts
- server/api/recording/[id]/edit.ts
- server/api/recording/[id]/delete.ts
- server/api/recording/[id]/award.ts
- server/api/recording/[id]/archive.ts
- server/api/recording/[id]/tag/add.ts
- server/api/topic/[topic]/feed.ts
- server/routes/cdn/audio/[fileName]/index.ts
- server/assets/migrations/2026.7.0.surql
- tests/sequential/09-feeds.server.test.ts
- server/utils/RecordingManager.ts
- server/utils/ContentManager.ts
- server/utils/ModerationManager.ts
- server/utils/mediaCleanup.ts
- shared/types/index.ts
- shared/types/previews.ts
- docs/API.md
- tests/sequential/18-reports.server.test.ts
- tests/sequential/11-media.server.test.ts
- tests/sequential/14-voting.server.test.ts
- tests/parallel/media.server.test.ts
- tests/parallel/recording.browser.test.ts

## Progress Log
- 2026-12-03: Completed missing-file playback fallback, Recording voting coverage, staged-media public-surface checks, mixed-feed coverage, and audio cleanup retries. `yarn.cmd typecheck`, `yarn.cmd test` (367/367), and `yarn.cmd build` passed.
- 2026-12-03: Completed Recording detail layout and metadata-preloaded playback; added byte-range streaming with full range coverage. `yarn test` passed (366/366), `yarn build` passed, and detail-page changes passed `yarn typecheck`.
- 2026-12-03: Added threaded Recording comments and discussion-preserving audio deletion; `yarn test` passes (366/366), `yarn typecheck`, and `yarn build` pass.
- 2026-12-03: Added Recording action parity, transactional audio deletion/refund/cleanup, and focused lifecycle coverage; `yarn test --sequential` passes (129/129).
- 2026-12-03: Completed the Recording detail page with edit, award, archive, and delete handling.
- 2026-12-03: Connected the dedicated Recording page to the shared Feed controls and paginated, viewer-filtered endpoint.
- 2026-12-03: Added metadata-only RecordingPreview to the dedicated feed and MultiPreview, linked the Upload action to the recording editor, and invalidated the feed after publishing.
- 2026-12-03: Paused remaining work while Ticket 0042's generic media schema is designed; Audio report, appeal, moderation, and public-playback tests pass in the sequential suite (126/126).
- 2026-12-03: Added Audio reporting, moderation, appeal, and public-playback coverage; sequential tests pass.
- 2026-12-01: Returned to Planned to resume the Phase C4 audio detail, feed, and cleanup work.
- 2026-11-30: Added self-hosted podcast RSS as a follow-up that depends on published-audio playback and lifecycle support.
- 2026-09-28: Ticket created.
