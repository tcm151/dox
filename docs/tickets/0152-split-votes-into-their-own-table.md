# Ticket 0152: Split Votes Into Their Own Table

## Status
- State: Planned
- Priority: Low
- Next: Draft the vote table and migration for schema review, including a check for ambiguous legacy reactions.

## Goal
Move votes, awards, and saves out of target records into a dedicated table. Keep the existing API responses and ranking rules, except for the intentional normalization of overlapping reactions.

## Requirements
- [ ] The `vote` table has at most one record per target and actor. It stores one optional reaction (`positive`, `misleading`, or `negative`), with award and save state independent of the reaction and of each other.
- [ ] Migration preserves existing awards, saves, and unambiguous reactions without replaying side effects. It normalizes overlapping reactions as described below. Fresh installs and upgraded databases use the same schema.
- [ ] Existing reads and vote responses still return the same `votes.*` arrays of user IDs. Counts, current-user indicators, saved-item queries, and ranking keep working. Score inputs change only where reactions are normalized.
- [ ] Following a user or topic sets the actor's reaction to positive, replacing any existing reaction in the same transaction. Unfollow does not reset a reaction. Ordinary reset removes only the reaction, not an award or save.
- [ ] Duplicate awards cannot transfer tokens twice. Poll responses and follow relationships remain separate from vote storage, and existing target eligibility and voting settings still apply.

## Tasks
- [ ] Draft the schema and versioned migration first. Verify fresh creation, upgrade, and replay before dependent implementation.
- [ ] Move all vote writers, including automatic author votes, user and topic follows, awards, saves, and deletion cleanup, to the new storage. Reconstruct the existing response arrays without exposing any new fields.
- [ ] Verify that compatibility reads and saved-item lookups use indexed queries and that vote changes update Discover and other ranked feeds. Compare representative ranking and read costs before deciding whether to persist derived counts.
- [ ] Cover migration normalization, API response parity, vote/reset/follow transitions, concurrent awards, deletion, saved-item lookups, and ranked-feed updates.

## Notes
- Ticket 0048 keeps poll responses distinct from generic positive, misleading, and negative content votes.
- Ticket 0167 owns adding saved feeds as an engagement target. This ticket does not extend target eligibility.

## Design
- A follow can currently add a positive reaction without clearing another one. Keep positive when it overlaps in historical data, matching the new follow rule. If both negative and misleading exist without positive, flag that data for review rather than guessing which came last; the arrays have no timestamps.
- Reactions, saves, and awards can coexist. Remove the row when none remain. Store an award and its token transfer atomically.
- Preserve existing access and response contracts, including voter IDs. Preserve historical engagement cast by a deleted account on surviving targets without merging actors into `user:deleted`. Remove vote rows for hard-deleted targets and preserve the existing behavior for retained content.
- Keep the current score formula and visit weighting. If ranking needs stored counts, update them in the same transaction as the corresponding reaction change; the vote rows remain authoritative.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/index.ts
- server/api/vote/
- server/utils/repos/ContentManager.ts
- server/utils/repos/EngagementManager.ts
- server/utils/repos/TopicManager.ts
- tests/parallel/votes.server.test.ts
- tests/sequential/13-voting.server.test.ts

## Progress Log
- 2026-12-18: Agreed on one record per actor and target, existing API responses, and positive votes replacing other reactions on follow.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-29: Ticket created.
