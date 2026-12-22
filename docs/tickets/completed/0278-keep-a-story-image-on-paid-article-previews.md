# Ticket 0278: Choose a Preview Image for Posts

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Let authors choose one attached image as the preview for a public or paid post before publishing.

## Requirements
- [x] Signed-out readers and readers below the required tier see the selected image on publication homepage cards and feed previews alongside the public excerpt and membership indicator when site visibility allows it.
- [x] Redacted responses expose at most the selected image through a post-scoped delivery path that serves the uploaded image without changing access to its original media URL. The body, comments, and metadata or URLs for all unselected attachments remain protected. If the selection is absent or no longer eligible, show no image. Reordering attachments never changes which image is public.
- [x] Readers with access still receive the full article and all attachments in their original order. Public post cards honor the selection or keep the first-attachment fallback when there is no selection. Gated links, galleries, and recordings keep their existing behavior.
- [x] Authors can set or clear the selection while drafting. Before publishing a paid post, the editor makes it clear that readers without a membership can download the selected image. Published posts cannot change their selection, and existing posts are not backfilled.

## Tasks
- [x] Trace how attachment order, redacted post data, and image authorization determine the story image today. Decide whether to use the uploaded image or a derivative.
- [x] Persist an optional media ID on posts and post drafts, not an attachment position. Validate the choice with shared image attachment validation. Share the delivery eligibility rule between the response projection and the post-scoped image route.
- [x] Add selection and disclosure to the draft and publish flows. Render the selected image on homepage and feed cards without exposing unselected attachments to nonmembers.
- [x] Document the post preview contract and add draft and publication regression cases.
- [x] Run the regressions for a non-first selection, attachment reordering, archived images, clearing a draft selection, rejected edits, unselected images, and private-site access. Verify rendering on both card types in a browser.

## Notes
- Ticket 0241 established paid-content redaction. This is a narrow exception for one public story image, not access to the rest of the article or its media.
- Locked posts keep their attachment list redacted. The chosen image is a separate preview, and original CDN and metadata endpoints still enforce their existing access rules.
- Attachments can be reused. Selecting an image must not change its visibility on other posts or make the general media endpoint public. An image deliberately published as a story image can be downloaded, so do not treat the same image as confidential elsewhere.
- Start with the uploaded image. Consider smaller derivatives for compact layouts in a follow-up to Ticket 0036. Newsletter and post-alert email rendering are out of scope.

## Relevant Files
- app/pages/editor/post.vue
- app/components/system/previews/PublicationCard.vue
- app/components/system/previews/PostPreview.vue
- app/utils/postPreviewImage.ts
- server/assets/schema.surql
- server/utils/repos/PostManager.ts
- server/utils/repos/MediaManager.ts
- server/utils/repos/PublicationAccessManager.ts
- server/middleware/privateAccess.ts
- server/api/image/[id]/index.ts
- server/routes/cdn/image/[id]/index.ts
- server/routes/cdn/post/[id]/preview-image.ts
- tests/parallel/drafts.server.test.ts
- tests/parallel/editor-post.browser.test.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-22: Pipeline run 71 on `a87b311a` passed type checks and the draft, publication API, and browser tests. Tests covered choosing and clearing an image other than the first attachment, access to the selected image on paid posts, reordering, archival, and display on homepage and feed cards. A preview image `404` leaves the headline, excerpt, and membership indicator visible.
- 2026-12-22: The browser regression now checks the saved draft request includes the chosen image and the update omits it after clearing, without removing either attachment.
- 2026-12-22: Added API regression cases for reordering attachments and archiving the selected image. The test checks that the signed-out response keeps the original selection after reordering, then omits it and leaves the post locked after archival. The preview URL must also stop serving the archived image. Test execution is pending.
- 2026-12-22: Made homepage and feed cards omit a selected preview image that fails to load, without substituting another attachment. Extended the publication browser regression to check that the homepage card keeps its title, excerpt, and membership indicator after a preview-image 404. Browser execution is pending.
- 2026-12-22: Made the paid preview-image disclosure accessible as help text for the picker. Extended the editor regression to check the public and paid defaults, choosing a non-first image, and clearing the choice. Browser execution is pending.
- 2026-12-22: Pipeline run 68 stopped at Nuxt typecheck because the single-item access projection could be typed as absent. Added an explicit error for a missing result rather than returning unfiltered content. The build, regressions, and rendered checks still need to run.
- 2026-12-22: Added publish-time preview selection for public and paid posts, including draft persistence and post-scoped delivery. The published edit route still changes only the body. Regression execution and rendered checks are pending.
- 2026-12-22: Traced attachment order, redaction, and image delivery. Confirmed explicit selection of an attached image rather than automatic first-image exposure, with the uploaded image used initially.
- 2026-12-22: Ticket created.
