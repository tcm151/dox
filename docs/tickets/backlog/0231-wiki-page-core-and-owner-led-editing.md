# Ticket 0231: Wiki Page Core and Owner-Led Editing

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Define the wiki-page record and ownership contract.

## Goal
Add structured wiki pages that fit ClassicForum's topic-based model. Establish page ownership and direct-edit permissions for the initial owner-led workflow.

## Requirements
- [ ] Wiki pages have a canonical identity, title, body, owner, and one or more existing topic associations.
- [ ] Readers can open a page and browse wiki pages associated with a topic; topic associations provide categories without a nested page/forum tree.
- [ ] The page owner and assigned topic moderators/admins can create and directly edit pages; other members cannot directly change published pages in this phase.
- [ ] Page create, read, and edit workflows enforce ownership, topic-moderation, and normal publishing rules with focused tests.

## Tasks
- [ ] Define the page contract, topic association behavior, ownership, and lifecycle states.
- [ ] Add shared types, schema, and a migration for wiki pages.
- [ ] Implement authorized page create, read, and owner/moderator edit workflows.
- [ ] Build page authoring, detail, and per-topic index views using existing editor and topic patterns.
- [ ] Add focused API and browser coverage for lifecycle, permissions, topic organization, and unavailable pages.

## Notes
- Topic associations are the initial organization model; a separate page hierarchy and user-group access system are out of scope.
- Community members can recommend edits through Ticket 0232; direct collaborative editing is deferred to Ticket 0235.
- Page history and ContentLog integration are tracked separately in Ticket 0234.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- app/pages/topic/
- app/pages/
- TBD

## Progress Log
- 2026-12-13: Ticket created.
