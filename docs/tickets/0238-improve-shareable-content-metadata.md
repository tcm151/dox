# Ticket 0238: `Improve Shareable Content Metadata`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Audit metadata on published content detail pages and define consistent social-preview fields and fallbacks.`

## Goal
Improve how published ClassicForum content appears when its URL is shared on external websites and messaging platforms. Content detail pages should provide complete, accurate metadata in the initial server-rendered HTML so external crawlers can generate useful previews.

## Requirements
- [ ] Published post, thread, link, gallery, and recording detail pages expose consistent Open Graph and Twitter Card metadata in server-rendered HTML.
- [ ] Metadata includes an accurate title, useful plain-text description, author where applicable, canonical page URL, and a valid preview image when available.
- [ ] Missing or empty content fields use sensible per-type fallbacks and do not produce broken or misleading metadata.
- [ ] Metadata values are safely serialized, bounded where needed, and do not expose session tokens or private viewer-specific data.
- [ ] Browser or server-rendered response tests verify metadata for representative content types, including fallback behavior.

## Tasks
- [ ] Audit existing page metadata and identify reusable fields and content-type fallbacks.
- [ ] Add a shared metadata helper or composable for consistent titles, descriptions, canonical URLs, and social-card tags.
- [ ] Apply the shared metadata behavior to published content detail pages.
- [ ] Add focused coverage that inspects the initial server-rendered HTML for metadata and fallback values.

## Notes
- Tickets 0040 and 0041 cover extracting and displaying remote Link preview metadata; this ticket concerns metadata emitted by ClassicForum detail pages when those pages themselves are shared.
- Prefer content already available to each detail page; this ticket does not add remote metadata fetching or change content publication.

## Relevant Files
- app/app.vue
- app/pages/post/[id].vue
- app/pages/thread/[id].vue
- app/pages/link/[id].vue
- app/pages/gallery/[id].vue
- app/pages/recording/[id].vue
- tests/parallel/

## Progress Log
- 2026-12-14: Ticket created.
