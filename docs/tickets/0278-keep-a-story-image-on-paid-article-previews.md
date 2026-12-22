# Ticket 0278: Choose a Preview Image for Posts

## Status
- State: In Progress
- Priority: Medium
- Next: Run the draft and publication regressions and confirm both card layouts show the intended image in a browser.

## Goal
Let authors choose one attached image as the preview for a public or paid post before publishing.

## Requirements
- [ ] Signed-out readers and readers below the required tier see the selected image on publication homepage cards and feed previews alongside the public excerpt and membership indicator when site visibility allows it.
- [ ] Redacted responses expose at most the selected image through a post-scoped delivery path that serves the uploaded image without changing access to its original media URL. The body, comments, and metadata or URLs for all unselected attachments remain protected. If the selection is absent or no longer eligible, show no image. Reordering attachments never changes which image is public.
- [ ] Readers with access still receive the full article and all attachments in their original order. Public post cards honor the selection or keep the first-attachment fallback when there is no selection. Gated links, galleries, and recordings keep their existing behavior.
- [ ] Authors can set or clear the selection while drafting. Before publishing a paid post, the editor makes it clear that readers without a membership can download the selected image. Published posts cannot change their selection, and existing posts are not backfilled.

## Tasks
- [x] Trace how attachment order, redacted post data, and image authorization determine the story image today. Decide whether to use the uploaded image or a derivative.
- [x] Persist an optional media ID on posts and post drafts, not an attachment position. Validate the choice with shared image attachment validation. Share the delivery eligibility rule between the response projection and the post-scoped image route.
- [x] Add selection and disclosure to the draft and publish flows. Render the selected image on homepage and feed cards without exposing unselected attachments to nonmembers.
- [x] Document the post preview contract and add draft and publication regression cases.
- [ ] Run the regressions for a non-first selection, clearing a draft selection, rejected edits, unselected images, and private-site access. Verify rendering on both card types in a browser.

## Notes
- Ticket 0241 established paid-content redaction. This is a narrow exception for one public story image, not access to the rest of the article or its media.
- Locked posts keep their attachment list redacted. The chosen image is a separate preview, and original CDN and metadata endpoints still enforce their existing access rules.
- Attachments can be reused. Selecting an image must not change its visibility on other posts or make the general media endpoint public. An image deliberately published as a story image can be downloaded, so do not treat the same image as confidential elsewhere.
- Start with the uploaded image. Consider smaller derivatives for compact layouts in a follow-up to Ticket 0036. Newsletter and post-alert email rendering are out of scope.

## Relevant Files
- app/pages/editor/post.vue
- app/components/system/previews/PublicationCard.vue
- app/components/system/previews/PostPreview.vue
- server/assets/schema.surql
- server/utils/repos/PostManager.ts
- server/utils/repos/MediaManager.ts
- server/utils/repos/PublicationAccessManager.ts
- server/middleware/privateAccess.ts
- server/api/image/[id]/index.ts
- server/routes/cdn/image/[id]/index.ts
- server/routes/cdn/post/[id]/preview-image.ts
- tests/parallel/drafts.server.test.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-22: Added publish-time preview selection for public and paid posts, including draft persistence and post-scoped delivery. The published edit route still changes only the body. Regression execution and rendered checks are pending.
- 2026-12-22: Traced attachment order, redaction, and image delivery. Confirmed explicit selection of an attached image rather than automatic first-image exposure, with the uploaded image used initially.
- 2026-12-22: Ticket created.
