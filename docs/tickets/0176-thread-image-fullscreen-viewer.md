# Ticket 0176: Thread Image Fullscreen Viewer

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Implement a full-screen viewer that opens at the selected thread image.`

## Goal
Let readers inspect thread image attachments in a full-screen viewer and navigate the complete attachment set without losing their place in the thread.

## Requirements
- [ ] Selecting an image from a thread preview or detail page opens the viewer at that image and includes every attachment in its original order.
- [ ] The viewer supports previous/next, swipe navigation, an image counter, and dismissal back to the originating thread.
- [ ] Opening an image from a thread preview does not also trigger the preview's thread navigation.
- [ ] Focused browser coverage verifies the starting image, attachment order, navigation, dismissal, and preview click behavior.

## Tasks
- [ ] Add a full-screen presentation around the existing `ImageSlideshow` navigation, starting at the selected attachment.
- [ ] Integrate the viewer with thread previews and thread detail while preserving accessible labels and click behavior.
- [ ] Add focused browser coverage for viewer navigation and dismissal.

## Notes
- Ticket 0011 established thread image uploads and existing display surfaces.
- Ticket 0160 covers tiled attachment layouts and per-thread image limits; this ticket covers full-screen viewing and can use existing attachment data.

## Relevant Files
- app/components/system/previews/ThreadPreview.vue
- app/pages/thread/[id].vue
- app/components/visualizers/ImageSlideshow.vue
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-03: Ticket created after separating viewer work from Ticket 0160.
