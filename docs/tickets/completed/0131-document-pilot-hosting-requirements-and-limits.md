# Ticket 0131: Document Pilot Hosting Requirements And Limits

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Help prospective operators estimate whether the supported configuration suits their small community. Publish observed requirements and clear limits rather than unsupported capacity, cost, migration, or discoverability claims.

## Requirements
- [x] Guidance identifies the tested OS/architecture, Node.js version, database mode, storage layout, and reverse-proxy/TLS responsibilities.
- [x] A repeatable bounded measurement records idle and representative text/image workload memory, CPU, disk use/growth, and backup storage needs with the hardware, dataset, duration, and candidate version.
- [x] Measured observations are distinguished from minimum requirements or capacity guarantees; untested community sizes, platforms, and media-heavy workloads remain explicitly unverified.
- [x] Operators can find applicable upload sizes, media/token constraints, email-spool behavior, and configuration references without relying on broad unlimited-media claims.
- [x] Hosting, storage, email, and off-server backup cost considerations are documented without presenting the project's budget or unverified vendor prices as an operator quote.
- [x] Public-content indexing expectations and limitations are checked and documented; in-app search is not presented as proof of external search-engine indexing.
- [x] Manual migration/import limitations and operator-owned hosting/backup responsibilities are clear, and the guide is linked from the installation/adoption documentation.

## Tasks
- [x] Reuse the deployment profile and evidence from Ticket 0118 where applicable and define a small representative workload.
- [x] Collect the bounded baseline in an authorized environment and retain reproducible measurement details.
- [x] Reconcile actual configured media/email limits with existing architectural recommendations.
- [x] Check the supported release's public-content indexing behavior before describing it.
- [x] Publish operator-facing requirements, limitations, and cost considerations and link them from the Quickstart/adoption path.

## Notes
- Hosting documents default media and spool limits, out-of-scope imports, backup ownership, and one bounded WSL measurement. The released `robots.txt` still lists `/settings/` and does not list `/profile/`. This is a crawler directive, not access control or evidence of external indexing. The single resource run is not a capacity claim; repeat it before comparing runs.
- Completed Ticket 0064 supplies recommended policy defaults, not a measured hosting baseline.
- Keep embedded mode as the initial baseline and remote SurrealDB as an advanced option unless the pilot configuration is explicitly changed.
- This is not a broad load-testing program, SEO implementation project, importer, or automatic cloud-cost calculator. Record unknowns rather than adding optional features to satisfy a marketing claim.
- Coordinate public links with Ticket 0129 and distinguish this evidence from basic install/recovery acceptance.

## Relevant Files
- docs/Quickstart.md
- docs/Hosting.md
- docs/Backups.md
- docs/SurrealDB.md
- docs/Architecture.md
- README.md
- nuxt.config.ts
- app/app.vue
- public/robots.txt

## Progress Log
- 2026-12-01: Recorded one bounded WSL baseline for local candidate `2026.6.8` (`328ba8e0`): 15 idle intervals and a 10-minute five-session workload (616/616 HTTP 200), with CPU/RSS, data growth, and backup measurements. The verified database archive was 206,899 bytes; a timed repeat of the installer backup took 0.07 seconds. Media and `.env` archives were separately created and checksummed. Restarted and health-checked the sample `forum.service`. Full profile and limitations are in [Hosting](../../Hosting.md); this single WSL run is not a capacity guarantee.
- 2026-12-01: The owner confirmed the WSL test environment and sample deployment are available. The sample is currently running, so preserve it and use a separate isolated deployment for the baseline.
- 2026-11-29: The bounded measurement was not run because no authorized disposable host is available. The shared app and production were not used; the ticket is blocked pending host authorization.
- 2026-11-28: Expanded `public/robots.txt` to exclude private account/role surfaces, editors, appeals, API endpoints, registration, topic tools, and internal search while leaving public feeds and content detail routes crawlable. Updated Hosting to distinguish the upcoming source rules from the deployed `2026.6.6` behavior. The directives do not enforce privacy; workload and backup-storage measurements remain open.
- 2026-11-28: On the signed-out `2026.6.6` example deployment, opened `/robots.txt`; it disallows `/admin/`, `/developer/`, and `/settings/`, but does not list `/profile/`. This matches the Hosting guide's record for `2026.6.6`; the workspace `robots.txt` has since changed for the upcoming release, so current deployment and source differ. These rules guide crawlers, not access control or proof of external indexing. No workload or backup-storage measurements were run; the bounded measurement remains open pending an authorized test environment.
- 2026-11-27: Opened `/robots.txt` on the `2026.6.6` example deployment and compared the served rules with source. Updated Hosting to explain the old `/settings/` rule and what operators need to budget for. Did not check external search-engine indexing or collect workload measurements.
- 2026-11-27: Confirmed the documented limits and backup responsibilities and their links from Quickstart. No hosting measurements or crawler checks were performed.
- 2026-11-19: Recorded the production profile in [Hosting](../Hosting.md): Ubuntu 22.04.4 x86_64, Node `24.22.3`, release `2026.6.5`, and remote SurrealDB. WSL reproduced redirects on Node `22.14.0`; Node `24.18.0` passed. Resource and backup measurements remain open.
- 2026-11-18: Read-only production inspection reported version `2026.6.3`, ref `v2026.6.3`, commit `20c02b9b5b83645ed7165838ca29dd6e3272b77c`, and app/database readiness. Host/runtime/database details, production artifact checksum, and capacity measurements remain unknown.
- 2026-11-18: Added the hosting profile, workload plan, and source-backed limits. User reports a successful full production install at `forum.tcmdev.ca`; exact deployment details and capacity remain unknown.
- 2026-11-17: Ticket created. No hosting measurements, cost estimates, indexing checks, or capacity validation were performed.
