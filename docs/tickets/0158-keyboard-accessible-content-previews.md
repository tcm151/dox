# Ticket 0158: Make Content Previews Keyboard Accessible

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Audit the preview components and select a semantic link pattern that preserves existing card interactions.

## Goal
Make content previews usable by keyboard and assistive-technology users by providing semantic, keyboard-focusable links to their detail pages. Preserve existing pointer interactions and keep nested actions independently operable.

## Requirements
- [ ] Each supported content preview exposes a keyboard-focusable semantic link to its detail page with a useful accessible name.
- [ ] Activating the link with Enter opens the expected detail route without nesting interactive elements or interfering with other preview controls.
- [ ] Existing pointer interactions and nested links or controls continue to work.
- [ ] Focused browser regressions cover the supported preview types and verify their destinations.

## Tasks
- [ ] Audit preview components rendered through `MultiPreview` and identify each detail destination and nested interactive control.
- [ ] Implement semantic detail links while preserving current pointer behavior.
- [ ] Add focused keyboard browser tests for representative preview types and their destinations.
- [ ] Record keyboard and accessibility-tree findings for Ticket 0138.

## Notes
- Ticket 0138's read-only keyboard review on local development `2026.6.7` found that feed preview cards are clickable `<div>` elements skipped by Tab; nested controls such as image slideshow arrows remain reachable.
- The owner chose to defer implementation to this follow-up. Preserve existing card-click behavior and avoid wrapping previews that contain nested links or controls in another link.
- Ticket 0138 is complete for its documented keyboard/browser baseline; it did not include actual screen-reader testing. This follow-up owns keyboard access to preview destinations.

## Relevant Files
- app/components/system/previews/MultiPreview.vue
- app/components/system/previews/PostPreview.vue
- app/components/system/previews/LinkPreview.vue
- app/components/system/previews/ThreadPreview.vue
- app/components/system/previews/GalleryPreview.vue
- app/components/system/previews/SearchCommentPreview.vue
- tests/parallel/feed.browser.test.ts
- tests/parallel/search.browser.test.ts

## Progress Log
- 2026-11-30: Ticket created.
