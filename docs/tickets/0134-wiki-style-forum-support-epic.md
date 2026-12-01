# Ticket 0134: Wiki-Style Forum Support Epic

## Status
- State: `Planned`
- Priority: `Low`
- Next: Define the core wiki page workflows and first-release maintenance scope.

## Goal
Expand ClassicForum to support wiki-style community forums with structured, collaborative pages connected to discussion. This epic coordinates the product scope and linked implementation tickets for page history, permissions, navigation, and discussion.

## Requirements
- [ ] The agreed scope covers structured wiki articles, collaborative editing and permissions, revision history and restore, hierarchical or categorized navigation, and discussion attached to wiki pages.
- [ ] The page model and user workflows define ownership, editing and moderation permissions, revision behavior, page organization, and how wiki discussion relates to existing forum content.
- [ ] Implementation is divided into linked child tickets with distinct, testable acceptance criteria and explicit dependencies.
- [ ] Wiki support is not described as available in releases or public materials until its implementation tickets are complete and verified.

## Tasks
- [ ] Define the target wiki workflows and how wiki pages relate to existing posts, threads, topics, and collections.
- [ ] Agree the collaboration model, permission boundaries, revision and restore behavior, page organization, and attached-discussion experience.
- [ ] Evaluate whether the initial wiki needs recent-change discovery, diffs, and visible page maintenance or quality signals; record what is in or out of the first release.
- [ ] Create and link scoped child tickets for the agreed data model, authoring, access control, history, navigation, discussion, and validation work.
- [ ] Keep roadmap and public feature descriptions aligned with verified delivery milestones.

## Notes
- The scope above reflects the requested capabilities: structured pages/articles, edit history and restore, collaborative editing and permissions, hierarchical/category navigation, and page-attached discussion.
- This is the umbrella ticket; no implementation child tickets are created yet. Add links as scope is agreed and work is split.
- The comparative review of the Official Terraria Wiki surfaced Recent Changes with timestamps, contributors, diffs, and page histories, plus page maintenance/status signals. Treat these as workflow questions to evaluate, not automatic first-release requirements; the example is one game wiki, not a universal model.
- Related backlog: Ticket 0092 covers ordered post/thread collections; Tickets 0093, 0094, and 0095 cover post/thread history, not wiki pages; Ticket 0017 covers topic rule history. These are context, not prerequisites.
- Ticket 0129 says unfinished wiki workflows must not be presented as supported.

## Relevant Files
- docs/Roadmap.md
- app/pages/editor/
- app/pages/topic/
- app/pages/post/
- app/pages/thread/
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/

## Progress Log
- 2026-11-30: Added research-informed scope questions for wiki activity history and page maintenance signals.
- 2026-11-19: Ticket created.
