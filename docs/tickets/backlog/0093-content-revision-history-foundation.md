# Ticket 0093: Content Revision History Foundation

## Status
- State: Deferred
- Priority: Medium
- Next: When scheduled, probe native reverse diffs on SurrealDB 3.3.5 before choosing the stored patch format.

## Goal
Create a shared, durable `contentLog` contract for existing post and thread edits, using immutable diffs that can be inspected and applied to reconstruct or restore content safely.

## Requirements
- [ ] `ContentLog` follows the `ModeratorLog` and `PaymentHistory` audit shape (`actor`, `action`, `target`, `details`, `time`) and records append-only, reversible body changes for posts and threads.
- [ ] Each successful post or thread content edit appends its change entry atomically with the content update; no-op edits do not create history.
- [ ] Log entries remain immutable through ordinary content-edit APIs and are sufficient to reconstruct prior content or apply a restore safely.
- [ ] History lists revision metadata and returns one selected body on demand. Both reads are private to the current author, scoped moderators, and admins, subject to current content access. Only scoped moderators and admins may restore.
- [ ] Retain at most the latest 50 saved body edits per item, with no age cutoff. Deletion, redaction, and account wipe remove the affected body history. Account deletion that keeps the current content also keeps its history without attribution to the removed account.
- [ ] Moderator restores and admin purges leave metadata-only `ModeratorLog` entries that survive pruning or purging `ContentLog`.
- [ ] Focused tests cover exact patch round-trips, authorization, purge behavior, and fresh-install and upgrade behavior on SurrealDB 3.3.5.

## Tasks
- [x] Define the audit shape, captured fields, attribution, retention, and authorization.
- [ ] Probe native reverse patches for exact replay and compare their stored size with the application splice before choosing a format.
- [ ] Verify atomic body/history writes, stale-base rejection, and oldest-first pruning with the embedded SurrealDB 3.3.5 runtime.
- [ ] Add ContentLog types, schema, and migration.
- [ ] Append change entries consistently from post and thread edit workflows in the same transaction as each content update.
- [ ] Add authorized metadata and single-revision body reads for the follow-up UI tickets.
- [ ] Wire history cleanup, actor reassignment, and the audited admin purge into the owning workflows.
- [ ] Test atomicity, immutability, reconstruction/restoration, migration behavior, and access control.

## Notes
- User-facing post and thread history, moderator review, and revert behavior are split into Tickets 0094 and 0095.
- Topic rule history remains separate in Ticket 0017.
- Wiki-page history is a later extension tracked by Ticket 0234; establish this contract for existing posts and threads first.

## Design Decisions
- Use a `contentLog` table and `ContentLog` type. Write one entry per body edit or restore with the actual actor, action, target, timestamp, and versioned patch details. Use the resulting revision as the sequence number and make `(target, revision)` unique. The owning edit or restore workflow writes the entry explicitly so actor attribution, rollback, and pruning do not depend on a generic record-update event.
- Capture post and thread body text only. The native candidate is `value::diff(newBody, oldBody)`, stored in `details` with a format version and before/after hashes. Before committing an edit, apply its candidate patch to the new body and require an exact match with the old body. On later replay, verify the newer body's hash before `value::patch(body, reversePatch)` and verify the older body's hash afterward. Do not normalize Unicode or line endings. Keep the application-computed reversible splice (code-point offset, removed text, inserted text) as the alternative if native replay is not reliable.
- Start existing content at revision zero. Recheck authorization and the submitted base revision in the edit transaction; save the body and edit metadata, append the actor and timestamp with the patch, and prune entries beyond the latest 50 in that transaction. Reject stale bases with `409`. Exact no-ops do not advance the revision or edit timestamp.
- List the current revision, oldest restorable revision, and retained edit metadata (revision, actor, action, time, and source revision for restores). Reconstruct only the requested body by walking backward from a consistent snapshot of the current body and its log; never expose raw patches. Fail explicitly if the needed chain cannot be verified. The oldest restorable body is one revision before the earliest retained edit; with no retained edits, only the current body is available.
- A restore appends a new `ContentLog` revision against the current base and records the source revision. The same transaction writes a `ModeratorLog` entry with the source and resulting revision numbers, but no body text or patch. Tickets 0094 and 0095 own the restore actions.
- Hard deletion, redaction, or account wipe removes the affected body's history in the same transaction. If account deletion keeps authored content, keep its history. In either account-deletion flow, reassign the departing actor to `user:deleted` on surviving log entries without changing the revision chain.
- An explicit admin purge removes the item's entire chain, leaves the revision counter and current body unchanged, and writes a metadata-only `ModeratorLog` entry in the same transaction.

## SurrealDB Diff Findings
- The [3.3.5 diff implementation](https://github.com/surrealdb/surrealdb/blob/v3.3.5/surrealdb/expr/src/val/value/diff.rs) emits a Diff Match Patch `change` operation for text, rather than replacing the entire field. The [patch implementation](https://github.com/surrealdb/surrealdb/blob/v3.3.5/surrealdb/expr/src/val/value/patch.rs) uses best-effort matching and discards per-hunk success flags. A returned string alone does not prove exact replay.
- [UPDATE RETURN DIFF](https://github.com/surrealdb/surrealdb/blob/v3.3.5/surrealdb/core/src/doc/output.rs) returns a forward diff of the record, including other changed fields. [Changefeeds](https://surrealdb.com/docs/learn/querying/real-time/changefeeds) can provide reverse diffs, but their table-wide, time-based retention does not replace a per-item log with explicit actor, access, and purge rules.
- Probe exact round-trips for CRLF, Unicode, multi-hunk edits, and full rewrites; check wrong-base and corrupted-patch rejection, stored-patch replay across supported engine upgrades, and size against the splice on representative edits.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- docs/SurrealDB.md
- package.json
- server/api/post/
- server/api/thread/
- server/utils/repos/AccountManager.ts
- server/utils/repos/ModerationManager.ts

## Progress Log
- 2026-12-18: Settled retained-account attribution, moderator audit records, and on-demand revision reads.
- 2026-12-18: Matched ContentLog to the existing audit logs and identified native reverse diffs as a candidate. Runtime verification is pending.
- 2026-12-18: Settled 50-edit retention, history access, and purge policy.
- 2026-12-13: Reframed revision storage around an append-only ContentLog of diffs for existing posts and threads, with wiki-page support planned after the contract is established.
- 2026-11-12: Ticket created.