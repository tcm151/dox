# Ticket 0239: `Display Inline Image Alt Text in Posts`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the inline placement and accessible markup for image alt text in post content.`

## Goal
Make descriptive text for images embedded in post content visible to readers alongside the rendered images. Preserve the images' alternative text semantics and surrounding Markdown behavior.

## Requirements
- [ ] A Markdown image with non-empty alt text in a post displays that text visibly inline with its image, rather than only in the image's `alt` attribute.
- [ ] The rendered image retains its alt attribute, and omitted or empty alt text does not produce a visible placeholder.
- [ ] Multiple embedded images display their own descriptions in the correct association without breaking image sizing, links, sanitization, or non-image Markdown.
- [ ] Unit and rendered-post browser tests cover populated, empty, and multiple image descriptions.

## Tasks
- [ ] Define the inline description placement and accessible markup for rendered post images.
- [ ] Update the Markdown rendering and styling path used by post content to display non-empty image alt text.
- [ ] Add focused unit and browser regression coverage for image descriptions and preserved Markdown behavior.

## Notes
- Assume the visible description comes from the Markdown image alt text, not separate media metadata; confirm the exact visual placement before implementation.
- Ticket 0160 covers thread attachment tiling and limits; this ticket concerns Markdown images embedded in post bodies.

## Relevant Files
- app/utils/markdown.ts
- app/components/text/Markdown.vue
- app/assets/scss/_defaults.scss
- app/pages/post/[id].vue
- tests/unit/markdown.unit.test.ts
- tests/parallel/post-content.browser.test.ts

## Progress Log
- 2026-12-14: Ticket created.
