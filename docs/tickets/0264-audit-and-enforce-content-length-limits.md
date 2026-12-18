# Ticket 0264: Audit and Enforce Content Length Limits

## Status
- State: Planned
- Priority: Medium
- Next: Inventory expected and enforced text limits by field and submission path.

## Goal
Make sure submitted titles, bodies, descriptions, and other authored text respect their intended maximum lengths. Identify where limits are missing and where communities would benefit from changing them.

## Requirements
- [ ] Document the effective limits for authored text, including posts, threads, replies, comments, drafts, links, galleries, media metadata, publication excerpts, profile descriptions, and topic descriptions and rules. Identify missing or conflicting limits across forms, APIs, and storage.
- [ ] Enforce the agreed maximums on the server for every applicable create, edit, reply, and draft submission. Accept otherwise valid text at the limit and reject text one character over with a field-specific error, without truncating it.
- [ ] Where forms show or enforce a limit, use the same counting and normalization rules as the server. Preserve intentional draft differences and keep existing over-limit content readable and unchanged.
- [ ] Record which limits should remain fixed and which, if any, warrant an administrator setting. For each proposed setting, specify its use case, default, safe range, and how lowering it would affect edits to existing content.

## Tasks
- [ ] Trace submission paths from forms through the API to storage. Compare the existing limits and propose defaults for fields that lack one.
- [ ] Align validation and user-facing guidance with the agreed limits. Update the schema and migration only where storage constraints need to change.
- [ ] Add focused boundary tests for affected paths, including direct API submissions and Unicode or multiline input where counting rules differ. Document the effective limits in the API guide.
- [ ] Record configurability recommendations and open follow-up tickets for approved settings not already tracked.

## Notes
- Ticket 0262 owns the configurable thread-body limit. Use its agreed contract for the thread audit rather than adding a second setting.
- Post and comment edit routes currently check that content is a string without supplying a maximum, and their schema fields declare a string without a length assertion. Start by comparing those paths with their create and draft counterparts.

## Relevant Files
- app/pages/editor/
- app/components/form/MarkdownEditor.vue
- server/api/
- shared/utils/Validator.ts
- server/assets/schema.surql
- tests/parallel/editing-validation.server.test.ts
- tests/parallel/drafts.server.test.ts
- docs/API.md

## Progress Log
- 2026-12-18: Ticket created.
