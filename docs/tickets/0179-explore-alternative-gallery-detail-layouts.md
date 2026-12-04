# Ticket 0179: `Explore Alternative Gallery Detail Layouts`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Prototype alternative gallery layouts with full-screen viewing for review`

## Goal
Revisit the gallery detail page because its current image layout and image interactions are not meeting the desired experience. Compare distinct layout options and make gallery images open a full-screen viewer, so the preferred direction can be selected before the final design is implemented.

## Requirements
- [ ] Provide at least three materially distinct gallery detail layout options that can be tried and compared.
- [ ] Evaluate each option on desktop and mobile with galleries containing different image counts and content lengths.
- [ ] Preserve gallery metadata, descriptions, image descriptions, actions, and comments across the options.
- [ ] Clicking a gallery image opens an accessible full-screen viewer at that image, with navigation through the gallery, its image description, and clear dismissal.
- [ ] Get approval on a preferred option before removing the comparison prototypes and finalizing the layout.

## Tasks
- [ ] Review the current gallery detail page and identify the layout issues to address.
- [ ] Prototype and compare candidate layouts while preserving gallery content and including the full-screen viewer interaction.
  - [ ] Try a large featured image with a thumbnail strip.
  - [ ] Try a justified or masonry-style image grid.
  - [ ] Try a split image-and-details layout that adapts for mobile.
- [ ] Present the options with desktop and mobile comparisons and gather a preferred direction.
- [ ] Finalize the approved layout, implement the viewer interaction, remove unused prototypes, and add or update focused browser coverage.

## Notes
- Candidate layouts are starting points for comparison, not a decision on the final design.
- Match the image-viewer interaction to ThreadImages: open at the selected image, navigate the full set, show the selected image description, and support accessible dismissal.
- Scope is the gallery detail page; gallery feed previews are out of scope.

## Relevant Files
- `app/pages/gallery/[id].vue`
- `app/components/visualizers/ImageSlideshow.vue`
- `app/components/visualizers/ThreadImages.vue`
- `tests/parallel/galleries.browser.test.ts`

## Progress Log
- 2026-12-04: Clarified that gallery images should open a full-screen viewer, consistent with the thread image experience.
- 2026-12-04: Ticket created.
