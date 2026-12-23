# Ticket 0228: Community Forum Migration and Adoption Path

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Complete the source-format and core mapping assessment in Ticket 0229.

## Dependencies
- [0229](0229-community-import-source-and-data-mapping-assessment.md): Supported input artifacts and the core data map must be established before importer scope can be implemented or advertised.

## Goal
Give operators of existing forum communities a credible, documented path to evaluate and move to ClassicForum. Establish reusable migration, onboarding, and support workflows without promising compatibility before it is verified.

## Requirements
- [ ] An evidence-based adoption guide explains ClassicForum's differentiators and operational tradeoffs for community operators, distinguishing verified capabilities from planned or unsupported work.
- [ ] The first supported source platform, authorized export inputs, supported entity mappings, and explicit exclusions are defined before migration support is advertised.
- [ ] The migration path preserves agreed core data and relationships, including authorship, timestamps, ordering, and supported thread/reply structure, and reports imported, transformed, skipped, and failed records.
- [ ] Account and credential migration has a documented safe path, including any required password reset; plaintext passwords are never imported or stored.
- [ ] A rehearsal and cutover guide covers source backups, dry runs, validation, recovery or rollback, URL mapping/redirects, and post-migration onboarding.
- [ ] A sanitized representative export and focused tests verify supported mappings, relationships, media handling, repeat-run behavior, and error reporting.
- [ ] Migration from a source platform is not advertised as supported until a reproducible end-to-end migration and operator guidance are verified.

## Tasks
- [ ] Define the target community adopter profile and evidence-backed value proposition independently of any one source platform.
- [ ] Define the migration scope and data map.
  - [ ] Select the first supported source platform and identify administrator-authorized export formats.
  - [ ] Map accounts, forum structure, threads/posts/replies, timestamps, attachments/media, roles, and URLs to ClassicForum; document lossy or unsupported data.
  - [ ] Decide whether source-specific extensions and custom data, including wiki/resource content, are in scope or explicitly excluded.
- [ ] Design a safe import workflow for preflight, dry run, validation, failure recovery, and cutover.
  - [ ] Define account identity and credential continuity without plaintext password handling.
  - [ ] Define how existing URLs are mapped or redirected and how imported media is stored and served.
- [ ] Create scoped child tickets for the importer, representative fixtures and tests, URL/media handling, and operator documentation, with dependencies where required.
- [ ] Implement and validate the agreed migration path against a sanitized representative export.
- [ ] Publish source-specific migration, onboarding, and troubleshooting guidance; update public adoption entrypoints only after support is verified.

## Notes
- Ticket 0227 records completed competitor research; its report was retired after the selected migration and URL-preservation work was captured in Tickets 0228-0230.
- Ticket 0129 deliberately avoids promising an importer; update public adoption claims only after this ticket's migration path is verified.
- Ticket 0131 documents current hosting and manual-import limitations. This ticket establishes a potential migration capability for explicitly supported sources, not universal import coverage.
- Ticket 0134 decides the scope of wiki and resource workflows separately. This ticket must document how such source data is handled, but does not depend on those features being implemented.
- Only migrate data supplied or exported by an administrator authorized to do so. Treat source extensions and customizations as unsupported unless explicitly mapped and tested.
- Ticket 0229 assesses source formats and core data mapping. Ticket 0230 separately scopes legacy discussion-link redirects once source identifiers are established.

## Relevant Files
- README.md
- docs/API.md
- docs/Architecture.md
- docs/Quickstart.md
- docs/Hosting.md
- docs/Support.md
- shared/types/index.ts
- server/assets/schema.surql
- TBD

## Progress Log
- 2026-12-13: Reframed the migration and adoption scope around reusable community-import functionality rather than a single source platform.
- 2026-12-13: Added focused source-format and permalink follow-ups as Tickets 0229 and 0230 based on migration capability gaps identified during platform research.
- 2026-12-13: Ticket created.
