# Ticket 0192: Hotfix 2026.7.0 Legacy Data Migrations

## Status
- State: In Progress
- Priority: High
- Next: Hold the uncommitted candidate locally until committing and publishing are explicitly approved.

## Goal
Make upgrades to 2026.7.0 safe for databases carrying legacy report records without history and content references to deleted images. Ensure the hotfix runs automatically before 2026.7.0 and also repairs already-upgraded databases.

## Requirements
- [x] A database at 2026.6.8 applies 2026.6.9 before 2026.7.0, backfills missing report histories, and removes only dangling image references.
- [x] Valid image references survive conversion, and the report audit event is null-safe in fresh and upgraded schemas.
- [x] Focused tests cover the tagged 2026.6.8 upgrade path and the 2026.7.0 forward repair.
- [ ] Package version, migration, changelog, and CI validation are consistent for the hotfix release.

## Tasks
- [x] Add the 2026.6.9 compatibility migration before 2026.7.0 and a forward repair for databases already at 2026.7.0.
- [x] Make report audit event length checks null-safe in the fresh schema.
- [x] Add and run migration tests for missing report history and dangling image references.
- [ ] Run Pipeline validation for the approved release commit, then publish the 2026.7.1 tag and assets.

## Notes
- This hotfix targets operators who have not yet applied migration 2026.7.0; the 2026.6.9 migration is ordered before it by the migration runner.
- The forward migration handles databases already marked 2026.7.0, which skip 2026.6.9.
- Related completed work: Ticket 0042 and Ticket 0071.
- Local release validation passed on Windows with Node 24.18.0 and Yarn 1.22.22: `yarn.cmd install --frozen-lockfile`, `yarn.cmd typecheck:golar`, `yarn.cmd typecheck`, `yarn.cmd build`, and `yarn.cmd test` (394/394); `git diff --check` passed. Pipeline and publication remain pending.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/2026.6.9.surql
- server/assets/migrations/2026.7.0.surql
- server/assets/migrations/2026.7.1.surql
- tests/sequential/02-migrations.server.test.ts
- package.json
- CHANGELOG.md

## Progress Log
- 2026-12-04: Added tagged-baseline and forward-migration coverage; the v2026.6.8 disposable probe applied 2026.6.9 then 2026.7.0 and the v2026.7.0 forward probe passed. Local release checks passed, including `yarn.cmd test` (394/394); Pipeline/release remain pending.
- 2026-12-04: Ticket created.
