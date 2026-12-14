# Ticket 0232: Wiki Edit Recommendation Workflow

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Define recommendation payload, review states, and stale-edit handling.

## Dependencies
- [0231](0231-wiki-page-core-and-owner-led-editing.md): Recommendations require the wiki-page model and owner/moderator boundaries.
- [0234](0234-wiki-page-history-through-content-log.md): Accepted recommendations must create auditable wiki-page history entries.

## Goal
Let community members suggest improvements to wiki pages while keeping publication owner-led. Page owners and assigned topic moderators/admins review and decide whether to apply each suggestion.

## Requirements
- [ ] Authenticated members can submit a proposed page edit with an explanation without changing the published page.
- [ ] Page owners and assigned topic moderators/admins can accept or reject suggestions; unauthorized users cannot decide them.
- [ ] Accepting a suggestion applies it to the current page and records the editor, reviewer, and resulting change through ContentLog.
- [ ] Stale suggestions cannot silently overwrite newer page edits; the submitter or reviewer receives a clear resolution path.
- [ ] Suggestion creation, review, acceptance, rejection, authorization, and stale-state behavior have focused tests.

## Tasks
- [ ] Define suggestion payloads, lifecycle states, notifications, and stale-edit behavior.
- [ ] Implement authenticated suggestion submission and owner/moderator review actions.
- [ ] Apply accepted changes transactionally through the wiki-page edit and ContentLog workflows.
- [ ] Add focused server and browser coverage for permissions, conflicts, and review outcomes.

## Notes
- Suggestions are the initial collaboration model; direct member editing is deferred to Ticket 0235.
- Wiki-page ContentLog support is planned in Ticket 0234.

## Relevant Files
- shared/types/index.ts
- server/api/
- app/pages/
- tests/
- TBD

## Progress Log
- 2026-12-13: Ticket created.
