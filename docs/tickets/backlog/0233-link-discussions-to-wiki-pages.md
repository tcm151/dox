# Ticket 0233: Link Discussions to Wiki Pages

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Define the page-to-thread relationship and lifecycle behavior.

## Dependencies
- [0231](0231-wiki-page-core-and-owner-led-editing.md): A linked discussion requires the wiki-page model.

## Goal
Connect each wiki page to an ordinary ClassicForum discussion thread so readers can discuss and improve the knowledge page using existing thread and moderation workflows.

## Requirements
- [ ] A wiki page can link to its discussion through ordinary thread records, with navigation between the page and linked discussion.
- [ ] Discussion uses existing thread replies, permissions, moderation, and notifications; no separate page-comment system is introduced.
- [ ] Removing or archiving a page or thread preserves valid references and has explicit user-visible behavior.
- [ ] Linking, unlinking, navigation, and authorization have focused tests.

## Tasks
- [ ] Define whether a page can link to one or multiple threads, including creation, unlinking, and unavailable-target behavior.
- [ ] Add schema and API support for managing the association.
- [ ] Add page-to-thread and thread-to-page navigation.
- [ ] Add focused server and browser coverage for association lifecycle and permissions.

## Notes
- The associated discussion remains a normal thread and is separate from the page's owner-led content edits.
- Accepted-answer behavior belongs to the standalone question-and-answer feature in Ticket 0236.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- app/pages/thread/[id].vue
- app/pages/
- TBD

## Progress Log
- 2026-12-13: Ticket created.
