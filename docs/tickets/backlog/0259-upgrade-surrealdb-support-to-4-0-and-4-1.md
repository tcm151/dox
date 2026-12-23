# Ticket 0259: Upgrade SurrealDB Support to 4.0 and 4.1

## Status
- State: Deferred
- Priority: Medium
- Next: Identify compatible SurrealDB 4.0 releases for the embedded engine, remote server, and JavaScript SDK.

## Goal
Support SurrealDB 4.0 first, then 4.1, in both embedded and remote ClassicForum deployments. Verify each upgrade before declaring support for that version.

## Requirements
- [ ] With SurrealDB 4.0, fresh embedded and remote installations initialize successfully, and representative databases upgrade from the current supported deployment without losing data.
- [ ] Repeat the fresh-install and upgrade checks for SurrealDB 4.1 after validating 4.0. Rehearse a direct upgrade from the prior supported version only if upstream supports it; otherwise document the required intermediate step.
- [ ] At each stage, startup migrations, health checks, and representative authenticated reads and writes pass on both deployment modes. The full integration suite passes against the new embedded engine.
- [ ] Operator documentation lists the verified versions and explains the backup, upgrade, post-upgrade verification, and recovery steps for both modes.

## Tasks
- [ ] Review upstream release and upgrade notes for each target, including embedded native builds, JavaScript SDK compatibility, and storage or SurrealQL changes.
- [ ] Upgrade and validate 4.0.
  - [ ] Update the dependency pins and lockfile, and make any necessary compatibility changes. Follow schema-first review if schema or migrations need changes.
  - [ ] Validate fresh installs and upgrades on isolated embedded and remote databases. Compare representative records before and after the upgrade, and rehearse recovery from a pre-upgrade backup.
- [ ] Upgrade and validate 4.1 using the verified 4.0 deployment as the upgrade baseline.
- [ ] Record the exact tested version combinations and update the database and backup guides.

## Notes
- The current embedded engine is pinned to 3.3.5. Confirm the deployed remote version separately.
- Ticket 0148 covers the independent remote backup and restore rehearsal. Use isolated data for this work; this ticket does not authorize a production upgrade.

## Relevant Files
- package.json
- yarn.lock
- server/assets/schema.surql
- server/assets/migrations/
- server/plugins/01.startup.server.ts
- server/utils/repos/DatabaseQuery.ts
- docs/SurrealDB.md
- docs/Backups.md

## Progress Log
- 2026-12-17: Ticket created.
