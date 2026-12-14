# Ticket 0049: Poll Detail, Feed, and Lifecycle

## Status
- State: Deferred
- Priority: Medium
- Next: Define the poll detail and compact preview states for open, answered, closed, and expired polls.

## Dependencies
- [0047](0047-poll-creation-model-and-publishing.md): Detail pages and feed previews need published polls and their lifecycle rules.
- [0048](0048-poll-responses-and-results.md): Poll interactions and result displays need response handling and result calculations.

## Goal
Make polls discoverable and understandable across detail and feed surfaces while exposing complete, authorized closure, deletion, reporting, and result states.

## Requirements
- [ ] Poll detail renders open, answered, closed, expired, empty-result, and unavailable states accessibly.
- [ ] Polls render through a shared metadata preview and appear only in enabled, viewer-filtered aggregate, topic, following, user, and dedicated feed surfaces.
- [ ] Inline and detail responses share mutation and result behavior without stale or contradictory state.
- [ ] Poll detail supports threaded comments through the shared `CommentSection` and reuses applicable shared Content metadata and action surfaces.
- [ ] Owners and authorized moderators can close or delete polls according to documented lifecycle rules.
- [ ] Deleting a poll with discussion preserves its comments while redacting the poll content under the shared lifecycle rules.
- [ ] Reporting and content voting remain distinct from poll response controls.

## Tasks
- [ ] Build the canonical poll detail page, reusable metadata preview, and results components.
- [ ] Register Poll with `MultiPreview` and all applicable enabled feed queries and navigation.
- [ ] Add optimistic response handling with rollback and stale-result refresh behavior.
- [ ] Add threaded comments and integrate applicable shared Content metadata and action controls.
- [ ] Add explicit close and delete operations with owner and moderator authorization.
- [ ] Wire report, moderation, and content-vote actions separately from answer controls.
- [ ] Validate keyboard interaction, screen-reader labels, narrow layouts, stale responses, missing records, discussion retention, and mixed feeds.

## Notes
- Poll creation, responses/results, and detail/lifecycle are a planned feature chain. Keep the states consistent across compact and full views once the prerequisites land.
- Treat Poll as shared `Content` for common metadata, comments, and applicable actions; poll answer records and controls remain separate from generic votes.

## Relevant Files
- app/components/system/previews/MultiPreview.vue
- app/pages/feed.vue
- server/api/feed/popular.ts
- server/api/report/send.ts
- server/api/vote/[id]/positive.ts
- docs/Roadmap.md

## Progress Log
- 2026-12-03: Updated Poll detail and lifecycle scope to include shared Content surfaces, comments, and feed behavior.
- 2026-09-28: Ticket created.