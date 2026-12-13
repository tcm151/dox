# Ticket 0235: Collaborative Wiki Page Editing

## Status
- State: `Deferred`
- Priority: `Low`
- Next: Revisit direct collaborative editing after the owner-led workflow and ContentLog history are established.

## Dependencies
- [0231](../0231-wiki-page-core-and-owner-led-editing.md): Direct editing builds on the wiki-page model and owner governance.
- [0232](../0232-wiki-edit-recommendation-workflow.md): The owner-led recommendation workflow establishes the initial contribution and review boundaries.
- [0234](../0234-wiki-page-history-through-content-log.md): Direct edits require attributable, restorable ContentLog history.

## Goal
Move wiki contributions from owner-reviewed recommendations toward direct collaborative editing once the page model, governance, and change history are proven.

## Requirements
- [ ] The eligible contributor set and topic-moderator override behavior are explicit.
- [ ] Direct edits preserve editor attribution and append valid ContentLog changes.
- [ ] Concurrent or stale edits cannot silently overwrite another contributor's changes.
- [ ] Authorized owners and moderators can review and restore direct edits.
- [ ] Focused tests cover permissions, conflicts, attribution, and restoration.

## Tasks
- [ ] Define contributor eligibility, conflict handling, and how the recommendation workflow transitions to direct edits.
- [ ] Implement authorized direct editing with ContentLog integration.
- [ ] Add focused server and browser tests for concurrent edits, permissions, history, and restore.

## Notes
- This is a later phase; Ticket 0232's owner-reviewed recommendations are the initial contribution workflow.
- Do not add a separate user-group or general forum-tree permission model.

## Relevant Files
- shared/types/index.ts
- server/api/
- app/pages/
- tests/
- TBD

## Progress Log
- 2026-12-13: Ticket created as deferred follow-up.
