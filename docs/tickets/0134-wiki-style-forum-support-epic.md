# Ticket 0134: Wiki-Style Forum Support Epic

## Status
- State: `In Progress`
- Priority: `Low`
- Next: Begin the wiki-page model and owner-led authoring work in Ticket 0231.

## Dependencies
- [0231](0231-wiki-page-core-and-owner-led-editing.md): Wiki-specific workflows need a page model and owner-led authoring foundation.
- [0232](0232-wiki-edit-recommendation-workflow.md): Community edit proposals need the page and history workflows.
- [0233](0233-link-discussions-to-wiki-pages.md): Page-linked discussions depend on the wiki page model.
- [0234](0234-wiki-page-history-through-content-log.md): Wiki history and restore depend on the page model and established ContentLog contract.

## Goal
Build topic-organized wiki pages with owner-led editing, community edit recommendations, page history, and discussion through existing threads. This epic coordinates the first phase and its later collaborative-editing path without expanding the general forum permission model.

## Requirements
- [ ] The first phase supports structured wiki pages organized through existing topics, with no separate nested forum or access-control tree.
- [ ] Page owners and assigned topic moderators/admins directly manage pages; other members can recommend edits, with direct collaborative editing deferred to a later phase.
- [ ] Page changes use the shared ContentLog diff contract established for existing posts and threads, then extended to wiki pages with history and restore.
- [ ] Wiki pages can link to ordinary ClassicForum discussion threads and reuse existing reply and moderation behavior.
- [x] Questions and accepted answers are a separate feature tracked in Ticket 0236; a downloadable resource library is deferred.
- [x] Global Recent Changes and page quality/status signals are deferred; the first phase focuses on page-specific history.
- [x] Implementation is divided into linked tickets with distinct acceptance criteria and explicit dependencies.
- [ ] Wiki support is not described as available in releases or public materials until its implementation tickets are complete and verified.

## Tasks
- [x] Define the first-phase editing model, topic-based organization, linked-thread discussion, revision direction, and out-of-scope capabilities.
- [x] Create and link scoped tickets for page authoring, edit recommendations, linked discussions, and wiki history.
- [ ] Implement the owner-led wiki-page foundation and its dependent workflows.
- [x] Track direct collaborative editing as a later phase after owner-led editing and ContentLog history are established.
- [ ] Keep roadmap and public feature descriptions aligned with verified delivery milestones.

## Notes
- Topic categories and cross-links use the existing topic model; a nested page tree and new user-group permission system are not part of the first phase.
- The initial editing workflow is owner-led: members may recommend edits, and owners or assigned topic moderators/admins decide whether to apply them. Direct collaborative editing is a deferred follow-up in Ticket 0235.
- Ticket 0093 establishes diff-based ContentLog history for posts and threads; Ticket 0234 extends that settled contract to wiki pages.
- Ticket 0236 tracks question-and-answer discussions independently from wiki pages. A downloadable resource library is deferred and has no implementation ticket in this phase.
- Per-page history is in scope. A global Recent Changes feed and extra page-maintenance or quality signals are deferred.
- The first-phase discussion experience links a wiki page to a normal thread and reuses existing replies and moderation; it does not introduce a separate comment system.
- The comparative review of the Official Terraria Wiki surfaced Recent Changes with timestamps, contributors, diffs, and page histories, plus page maintenance/status signals. Treat these as workflow questions to evaluate, not automatic first-release requirements; the example is one game wiki, not a universal model.
- A 2026-12-13 review of [Citizens of the Imperium](https://www.travellerrpg.com/) found an internal Wiki Discussion forum, a separate link to the external Traveller Wiki, and a [Resources directory](https://www.travellerrpg.com/resources/) whose entries expose category labels, versions, ratings/reviews, download counts, and update links. The external wiki did not load, so its editing, history, and integration workflows remain unverified; these deployment observations are context, not feature requirements.
- Ticket 0092 remains focused on ordered post/thread collections; Ticket 0017 remains focused on topic-rule history.
- Ticket 0129 says unfinished wiki workflows must not be presented as supported.

## Relevant Files
- docs/Roadmap.md
- app/pages/editor/
- app/pages/topic/
- app/pages/post/
- app/pages/thread/
- shared/types/index.ts
- docs/SurrealDB.md
- server/assets/schema.surql
- server/assets/migrations/

## Progress Log
- 2026-12-13: Set a topic-organized, owner-led first phase with edit recommendations, linked normal threads, and ContentLog history; separated Q&A and deferred resource-library, global activity, status-signal, and direct-collaboration work.
- 2026-12-13: Added accepted-answer and resource-library scope decisions informed by Ticket 0227 and the TravellerRPG deployment review; deferred separate implementation tickets until scope is decided and ruled out separate forum-tree/user-group access work for now.
- 2026-11-30: Added research-informed scope questions for wiki activity history and page maintenance signals.
- 2026-11-19: Ticket created.
