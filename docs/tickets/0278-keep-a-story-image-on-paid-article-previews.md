# Ticket 0278: Keep a Story Image on Paid Article Previews

## Status
- State: Planned
- Priority: Medium
- Next: Confirm how publishers are told the first attachment is public and how to opt existing paid articles into that behavior before changing redaction.

## Goal
Keep the first attached image as the public thumbnail or story image for a paid publication article, even when the reader cannot see the full article.

## Requirements
- [ ] Signed-out readers and readers below the required tier see an eligible first attachment on publication homepage cards and feed previews alongside the public excerpt and membership indicator.
- [ ] Redacted post responses expose at most that first image through an image delivery path that follows site access settings. The body, comments, and metadata or URLs for later attachments remain protected. If the first attachment is absent or ineligible, show no image rather than substituting a later attachment.
- [ ] Readers with access still receive the full article and all attachments in their original order. Public articles and gated links, galleries, and recordings keep their existing behavior.
- [ ] The editor makes the public treatment of the first image clear before publishing or changing attachments. Previously protected images are not made public on existing paid articles without an explicit rollout decision.

## Tasks
- [ ] Trace how attachment order, redacted post data, and image authorization determine the story image today. Decide whether the public preview uses the existing image or a derivative and document how shared media is handled.
- [ ] Apply one server-side rule for public first-image eligibility and make the post previews render the image the server permits instead of hiding every image on a paid article.
- [ ] Add focused coverage for a paid post with multiple images, no image, and a first image that cannot be shown. Verify unauthorized and entitled responses, image delivery, and the publication homepage and feed cards. Update the documented paid-post preview contract.

## Notes
- Ticket 0241 established paid-content redaction. This is a narrow exception for one public story image, not access to the rest of the article or its media.
- Ticket 0036 covers generating smaller image derivatives. Newsletter and post-alert email rendering are out of scope.

## Relevant Files
- app/pages/editor/post.vue
- app/components/system/previews/PublicationCard.vue
- app/components/system/previews/PostPreview.vue
- server/utils/repos/PublicationAccessManager.ts
- server/api/image/[id]/index.ts
- server/routes/cdn/image/[id]/index.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- docs/API.md
- docs/Architecture.md

## Progress Log
- 2026-12-22: Ticket created.
