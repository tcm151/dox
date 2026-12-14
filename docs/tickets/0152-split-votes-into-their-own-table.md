# Ticket 0152: Split Votes Into Their Own Table

## Status
- State: `Planned`
- Priority: `Low`
- Next: `Define the vote record fields, supported vote types, and uniqueness rules.`

## Goal
Move persisted vote and engagement state out of arrays embedded in target records and into a dedicated table, while preserving existing behavior.

## Requirements
- [ ] The dedicated table stores all existing `votes.*` categories with their target and voter identities.
- [ ] Existing vote and engagement state is migrated without loss or duplicate records, and fresh installs use the same schema.
- [ ] Vote transitions, counts, scores, award/save behavior, and current-user indicators continue to work as before.
- [ ] Poll responses remain separate from generic content votes.

## Tasks
- [ ] Define the dedicated record shape and uniqueness rules for positive, misleading, negative, awards, and saves.
- [ ] Add the table and a versioned migration that backfills existing data and removes the embedded arrays.
- [ ] Update server reads and writes, shared types, and client data projections to use the dedicated table.
- [ ] Add coverage for migration, vote transitions, duplicate prevention, scores/counts, and award/save behavior.

## Notes
- Ticket 0048 keeps poll responses distinct from generic positive, misleading, and negative content votes.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/index.ts
- server/api/vote/
- server/utils/repos/ContentManager.ts
- tests/parallel/votes.server.test.ts
- tests/sequential/14-voting.server.test.ts

## Progress Log
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-29: Ticket created.
