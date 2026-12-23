# Ticket 0236: Question-and-Answer Discussions

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Define how questions are distinguished from ordinary threads and who can accept an answer.

## Goal
Provide a standalone question-and-answer discussion workflow, separate from wiki pages, so communities can identify questions and surface a useful accepted answer.

## Requirements
- [ ] Members can create a question distinct from an ordinary discussion while using the existing thread and reply model where appropriate.
- [ ] A question can have multiple replies and at most one accepted answer.
- [ ] The authority to accept, change, or clear an answer is explicit and enforced.
- [ ] Open/answered state is visible and searchable without changing ordinary discussion behavior.
- [ ] Focused tests cover question creation, answer acceptance, authorization, reopening, and ordinary-thread compatibility.

## Tasks
- [ ] Define whether question mode is selected per thread or enabled for a topic, and specify accepted-answer transitions.
- [ ] Implement question state and accepted-answer behavior without coupling it to wiki-page records.
- [ ] Add feed, detail, and search presentation for open and answered questions.
- [ ] Add focused server and browser coverage for state transitions and authorization.

## Notes
- This feature is independent from Ticket 0134's wiki-page work and does not require wiki pages or linked wiki discussions.
- Wiki discussion threads remain ordinary threads unless separately marked as questions under this feature.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/api/thread/
- app/pages/thread/
- tests/
- TBD

## Progress Log
- 2026-12-13: Ticket created as a standalone feature separate from wiki pages.
