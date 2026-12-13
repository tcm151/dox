# Ticket 0234: Wiki Page History Through ContentLog

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Confirm the wiki-page fields and permissions that belong in each ContentLog diff.

## Dependencies
- [0093](backlog/0093-content-revision-history-foundation.md): The shared ContentLog and diff/reconstruction contract must be established for existing post and thread edits first.
- [0231](0231-wiki-page-core-and-owner-led-editing.md): Wiki-page history requires the page model and edit workflow.

## Goal
Extend the established ContentLog contract to wiki pages so owners and authorized moderators can inspect and restore page edits without rewriting prior history.

## Requirements
- [ ] Each wiki-page content edit appends an immutable ContentLog diff with editor and timestamp attribution in the same transaction as the page update.
- [ ] Authorized users can inspect page-specific revision history and understand each change.
- [ ] Restoring an earlier page state creates a new ContentLog entry and preserves all intervening changes.
- [ ] Wiki history and restore enforce page-owner and topic-moderator authorization with focused tests.

## Tasks
- [ ] Define wiki-specific ContentLog fields, visibility, and restore authorization using the contract from Ticket 0093.
- [ ] Add wiki-page changes to the shared ContentLog write and reconstruction workflows.
- [ ] Build page-specific revision history and authorized restore actions.
- [ ] Add focused tests for diff reconstruction, restore, atomicity, and access control.

## Notes
- Apply this only after Ticket 0093 settles the diff format and behavior against the pinned SurrealDB runtime.
- A global Recent Changes feed and page-maintenance or quality signals are out of scope for this ticket.
- Edit recommendations are tracked in Ticket 0232 and must use this history path when accepted.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/api/
- app/pages/
- tests/
- TBD

## Progress Log
- 2026-12-13: Ticket created.
