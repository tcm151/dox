# Ticket 0093: Content Revision History Foundation

## Status
- State: Deferred
- Priority: Medium
- Next: Verify diff capture and patch application against the pinned SurrealDB runtime before defining the ContentLog contract.

## Goal
Create a shared, durable `contentLog` contract for existing post and thread edits, using immutable diffs that can be inspected and applied to reconstruct or restore content safely.

## Requirements
- [ ] Shared types and schema represent append-only `contentLog` entries linked to posts or threads, with editor and timestamp metadata plus a supported content diff.
- [ ] Each successful post or thread content edit appends its change entry atomically with the content update; no-op edits do not create history.
- [ ] Log entries remain immutable through ordinary content-edit APIs and are sufficient to reconstruct prior content or apply a restore safely.
- [ ] History reads enforce the agreed author and moderator authorization rules.
- [ ] Schema migration and focused tests verify diff capture/application against the pinned SurrealDB runtime and cover edits, authorization, and unavailable content.

## Tasks
- [ ] Define captured fields, attribution, retention, authorization, and diff-chain behavior.
- [ ] Verify which diff-return and patch-application operations are supported by the embedded SurrealDB 3.3.5 runtime; select a compatible representation.
- [ ] Add ContentLog types, schema, and migration.
- [ ] Append change entries consistently from post and thread edit workflows in the same transaction as each content update.
- [ ] Add authorized revision-history read paths for the follow-up UI tickets.
- [ ] Test atomicity, immutability, reconstruction/restoration, migration behavior, and access control.

## Notes
- User-facing post and thread history, moderator review, and revert behavior are split into Tickets 0094 and 0095.
- Topic rule history remains separate in Ticket 0017.
- Wiki-page history is a later extension tracked by Ticket 0234; establish this contract for existing posts and threads first.
- The repository pins the embedded engine at SurrealDB 3.3.5. Verify version-specific diff/patch behavior against that runtime rather than assuming the latest upstream documentation applies.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- docs/SurrealDB.md
- package.json
- server/api/post/
- server/api/thread/

## Progress Log
- 2026-12-13: Reframed revision storage around an append-only ContentLog of diffs for existing posts and threads, with wiki-page support planned after the contract is established.
- 2026-11-12: Ticket created.