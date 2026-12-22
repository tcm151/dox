# Ticket 0036: Generate Image Thumbnails On Upload

## Status
- State: Deferred
- Priority: Medium
- Next: Review the thumbnail availability field and upload rollback design before implementation.

## Goal
Generate a small derivative for uploaded post attachments so Classic Feed post previews and compact publication headline cards do not have to download the full-size image.

## Requirements
- [ ] New attachment uploads create a display image and a WebP thumbnail bounded to 480px on each side, without cropping, distortion, or upscaling. GIF thumbnails use the first frame; the full-size GIF stays animated.
- [ ] Image attachments expose an optional `thumbnailUrl` without changing `url`. Legacy uploads still render without a file backfill.
- [ ] `PostPreview` and compact publication headline cards prefer the thumbnail. Lead stories, supporting cards, Latest Stories, galleries, threads, detail pages, editors, and fullscreen viewers continue to use the full-size image.
- [ ] The thumbnail follows the same private-site, publication membership, and caching rules as the full-size image. Restricted feed responses do not expose either image URL.
- [ ] Thumbnail generation does not change token charges. An upload failure rolls back the record and charge and removes files from that attempt. When an image is deleted under the existing reference rules, both files are cleaned up.

## Tasks
- [ ] Review the image availability field and forward migration before changing dependent code. Do not modify the historical 2026.6.3 migration.
- [ ] Add derivative generation, file persistence, upload rollback, and trash cleanup to the existing image pipeline.
- [ ] Serve the derivative through the existing image CDN handler; add the optional URL to the image and attachment types and the affected preview projections.
- [ ] Update both small preview components without changing how media is revealed, opened, or laid out.
- [ ] Verify the served format, dimensions, download savings, authorization, legacy fallback, and cleanup.

## Notes
- Ticket 0248 supplies the compact publication headline rail. Ticket 0178 covers the separate compact feed layout and viewer interaction; neither is a prerequisite for generating thumbnails.
- Defer a historical backfill, arbitrary resizing, and multiple sizes until download measurements justify them.

## Design Investigation

### Size And Scope
- `PostPreview` caps the thumbnail box at 128 CSS pixels wide and 96 tall based on the loaded aspect ratio. A compact publication card with an image reserves a 4rem square (64px at the default root font size). A single 480px bound covers both at common high-density display sizes. Preserve the source ratio in the file: the existing preview CSS can contain it or crop it to a square as appropriate.
- Extend the existing Sharp processing for unlinked image uploads; linked profile and topic photos cannot be attached and have no consumer in this slice. Generate the derivative from the validated upload bytes so EXIF orientation is available before display encoding strips metadata. Preserve transparency and leave the full-size encoding unchanged. Calculate the token charge from the display file as today, not from both files.

### File And URL Contract
- Proposed storage: `image/<id>.thumb.webp` under the existing media data path. Keep the same media ID; no second media record or arbitrary width parameter. An optional availability marker on the image record, set after both files are written, can drive a computed `thumbnailUrl`. Legacy rows have no marker and use `url` without a failing thumbnail request.
- Proposed URL: `/cdn/image/<id>?variant=thumbnail`. Omit the selector for the existing display image. Accept only the fixed variant, serve it as `image/webp`, and reuse the handler's authorization before resolving either file. Do not override `private, no-store` for access-sensitive responses. A recorded thumbnail with a missing file is a storage inconsistency: log it and return a not-found response, rather than serving full-size bytes under the thumbnail URL.
- Publication and post feeds share feed hydration. Update that attachment projection and the separate projections that feed `PostPreview`, such as search and pins. Keep `thumbnailUrl` inside each attachment so server-side removal of `images` for restricted posts removes both URLs.

### Write And Cleanup Boundaries
- The current upload creates the media record and debits the wallet in one transaction, then writes one file. Generate both buffers before that transaction. Keep the main record and charge together, stage the files under the media directory, and publish thumbnail availability only after both writes succeed.
- If a write or availability update fails, remove the staging and final files from that attempt, and remove the record and refund the stored charge at most once. Retain failed removals for retry. The database and filesystem cannot share a transaction; distinguish handled rollback from abrupt termination and review how to recover interrupted uploads before implementation.
- Direct deletion and content/account cleanup already converge on `mediaTrash`. Teach the worker to remove the deterministic sidecar before acknowledging an image cleanup item, even if the main file is already gone. Missing sidecars are normal for legacy images. Leave the derivative in place while a shared image is still referenced.

### Validation Plan
- Use a large EXIF-rotated photo, a small transparent image, and an animated GIF. Check decoded WebP dimensions, transparency, no upscaling, and a still GIF thumbnail. Compare the thumbnail's orientation with the served full-size photo, not just the source upload: the existing display encoder can discard the rotation metadata, so verify both views agree before choosing whether to normalize both.
- Check the first and second file-write failure paths, token balances, final-reference deletion, and cleanup retry after one file was already removed. Compare authorized and unauthorized requests to both URLs, including cookie-based access on a private site.
- At phone and desktop widths, confirm both small card surfaces request the thumbnail, a legacy image requests only the full-size URL, and opening the story or viewer still requests full-size media. Compare transferred bytes with a cold cache using a representative large photo; do not assume every WebP derivative is smaller than its source.

## Relevant Files
- server/utils/media.ts
- server/utils/mediaCleanup.ts
- server/utils/repos/MediaManager.ts
- server/utils/repos/PublicationAccessManager.ts
- server/api/image/upload.ts
- server/api/image/[id]/delete.ts
- server/api/post/index.ts
- server/api/publication/posts.ts
- server/routes/cdn/image/[id]/index.ts
- server/utils/feedPagination.ts
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/index.ts
- app/components/system/previews/PostPreview.vue
- app/components/system/previews/PublicationCard.vue
- tests/parallel/media.server.test.ts
- tests/sequential/21-publication.server.test.ts

## Progress Log
- 2026-12-22: Updated the compact publication image box from 3rem to 4rem after reviewing Ticket 0248's layout commits. The proposed 480px derivative and the two preview consumers are unchanged.
- 2026-12-21: Added compact publication headline cards to the proposed scope and documented the size, storage, access, rollback, and validation design. Implementation remains deferred.
- 2026-11-16: Narrowed thumbnail use to post previews and paused implementation by request.
- 2026-07-21: Ticket created.
