# Ticket 0178: Compact Image Thumbnails in Feed Previews

## Status
- State: Planned
- Priority: Medium
- Next: Define the compact preview behavior for posts and threads.

## Goal
Make image-bearing post and thread feed cards more compact by showing one small square thumbnail on the right, with text alongside it. Opening the thumbnail launches a fullscreen viewer for the item's full attachment set.

## Requirements
- [ ] Image-bearing post and thread previews show one right-aligned square thumbnail beside the preview text; previews without images retain their current layout.
- [ ] Selecting the thumbnail opens a fullscreen viewer at that image and allows navigation through every attachment in original order without navigating to the content detail page.
- [ ] The compact layout remains usable at narrow viewport widths without horizontal overflow, and thumbnail controls have accessible names.
- [ ] Focused browser tests cover previews with and without images, responsive layout, viewer navigation, and click behavior.

## Tasks
- [ ] Create or adapt a shared compact attachment preview that displays one thumbnail and opens the full attachment viewer.
- [ ] Integrate the compact treatment into post and thread feed previews while preserving content visibility and existing detail-page layouts.
- [ ] Add focused browser coverage for post and thread cards at desktop and mobile widths.

## Notes
- Ticket 0176 added the fullscreen viewer for thread attachments; reuse or generalize that behavior for post attachments.
- Ticket 0036 covers generated thumbnail assets. This ticket may use an available thumbnail URL, but does not require changing image storage or upload behavior.
- Scope assumption: compact thumbnails apply to post and thread feed previews; gallery previews and image detail pages remain unchanged.

## Relevant Files
- app/components/system/previews/PostPreview.vue
- app/components/system/previews/ThreadPreview.vue
- app/components/visualizers/ThreadImages.vue
- app/components/visualizers/ImageSlideshow.vue
- shared/types/previews.ts
- tests/parallel/feed.browser.test.ts
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-04: Ticket created.
