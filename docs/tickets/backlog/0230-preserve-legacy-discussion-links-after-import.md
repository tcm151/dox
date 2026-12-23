# Ticket 0230: Preserve Legacy Discussion Links After Import

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Define supported source URL patterns and the source-to-destination mapping contract.

## Dependencies
- [0229](0229-community-import-source-and-data-mapping-assessment.md): The supported source and stable source identifiers must be established before legacy URLs can be mapped safely.

## Goal
Preserve access to discussion links after a supported community migration by permanently redirecting legacy thread and reply URLs to the corresponding ClassicForum content.

## Requirements
- [ ] Supported legacy thread, paginated-thread, and individual-post URL forms are documented for each supported source.
- [ ] Each supported source thread or post identifier maps to the correct imported ClassicForum thread or reply context and receives a permanent redirect.
- [ ] Missing or ambiguous mappings never redirect to unrelated content; their behavior is explicit and tested.
- [ ] Focused tests cover supported URL forms, post-level destinations, and missing or ambiguous mappings.

## Tasks
- [ ] Define supported URL patterns and identifier mappings using the source findings from Ticket 0229.
- [ ] Implement a redirect resolver backed by the migration's source-to-destination mapping.
- [ ] Add focused tests for thread links, post links, pagination or anchors where applicable, and invalid mappings.
- [ ] Document redirect setup and verification in the migration cutover guidance.

## Notes
- Ticket 0228 includes URL mapping and redirects in the broader migration and adoption path.
- Preserve direct links to individual replies as well as discussion landing pages; unknown or ambiguous source identifiers must not resolve to unrelated content.

## Relevant Files
- app/pages/thread/[id].vue
- shared/types/index.ts
- TBD

## Progress Log
- 2026-12-13: Reframed permalink redirects as a platform-independent migration capability for supported community sources.
- 2026-12-13: Ticket created.
