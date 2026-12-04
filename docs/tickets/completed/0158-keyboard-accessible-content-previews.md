# Ticket 0158: Make Content Previews Keyboard Accessible

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make content previews usable by keyboard and assistive-technology users by providing semantic, keyboard-focusable links to their detail pages. Preserve existing pointer interactions and keep nested actions independently operable.

## Requirements
- [x] Each supported content preview exposes a keyboard-focusable semantic link to its detail page with a useful accessible name.
- [x] Activating the link with Enter opens the expected detail route without nesting interactive elements or interfering with other preview controls.
- [x] Existing pointer interactions and nested links or controls continue to work.
- [x] Focused browser regressions cover the supported preview types and verify their destinations.

## Tasks
- [x] Audit preview components rendered through `MultiPreview` and identify each detail destination and nested interactive control.
- [x] Implement semantic detail links while preserving current pointer behavior.
- [x] Add focused keyboard browser tests for representative preview types and their destinations.
- [x] Record keyboard and accessibility-tree findings for Ticket 0138.

## Notes
- Ticket 0138's read-only keyboard review on local development `2026.6.7` found that feed preview cards are clickable `<div>` elements skipped by Tab; nested controls such as image slideshow arrows remain reachable.
- The owner chose to defer implementation to this follow-up. Preserve existing card-click behavior and avoid wrapping previews that contain nested links or controls in another link.
- Ticket 0138 is complete for its documented keyboard/browser baseline; it did not include actual screen-reader testing. This follow-up owns keyboard access to preview destinations.

## Relevant Files
- app/components/system/previews/MultiPreview.vue
- app/components/system/previews/PreviewShell.vue
- app/components/system/previews/PostPreview.vue
- app/components/system/previews/LinkPreview.vue
- app/components/system/previews/ThreadPreview.vue
- app/components/system/previews/GalleryPreview.vue
- app/components/system/previews/RecordingPreview.vue
- app/components/system/previews/SearchCommentPreview.vue
- app/components/system/previews/FeedPreview.vue
- tests/parallel/feed.browser.test.ts
- tests/parallel/search.browser.test.ts
- tests/parallel/saved-feeds.browser.test.ts

## Progress Log
- 2026-12-04: Centralized pointer navigation for PreviewShell-backed content and saved-feed previews, removed duplicate card click handlers, and confined reply-to hover shading to the reply-to strip. `yarn.cmd test` passed (392/392), `yarn.cmd typecheck` passed, and `yarn.cmd build` passed.
- 2026-12-04: Reused PreviewShell in FeedPreview. Saved-feed browser coverage verifies keyboard focus and Enter navigation while retaining title-click navigation; `yarn.cmd test --file saved-feeds.browser.test.ts` passed (2 tests; 10/10 including setup).
- 2026-12-04: Completed keyboard-accessible preview destinations with browser coverage for all six supported preview types. `yarn.cmd test` passed (392/392), `yarn.cmd typecheck` passed, and `yarn.cmd build` passed. No manual screen-reader review was performed.
- 2026-11-30: Ticket created.
