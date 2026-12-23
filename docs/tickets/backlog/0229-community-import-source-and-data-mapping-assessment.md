# Ticket 0229: Community Import Source and Data Mapping Assessment

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: Select the first supported source platform and verify its authorized export artifacts.

## Goal
Establish a verified, administrator-authorized input format and core entity map for the first community-platform migration to ClassicForum. Identify limitations before implementing or advertising an importer.

## Requirements
- [ ] The first supported source platform and required export artifacts, including database and media inputs where applicable, are defined from reproducible evidence.
- [ ] Core accounts, forum structure, threads, posts/replies, attachments, and relevant relationships are mapped to ClassicForum records, with lossy transformations and exclusions recorded.
- [ ] A sanitized representative fixture or a documented blocker and concrete fixture request are provided; real community data, credentials, and personal data are not committed.
- [ ] Findings update the migration scope in Ticket 0228 without treating undocumented or extension-specific data as supported.

## Tasks
- [ ] Evaluate candidate source platforms by adopter need and availability of administrator-authorized export artifacts; select one initial source.
- [ ] Verify authorized database and media inputs for the selected source using a representative installation or sample.
- [ ] Map core entities and relationships to ClassicForum's existing domain and schema; record unsupported fields and extension dependencies.
- [ ] Define fixture coverage and the preflight checks needed to detect unsupported or inconsistent source data.
- [ ] Update the migration scope with evidence, limitations, and remaining validation needs.

## Notes
- Ticket 0228 tracks the broader migration and adoption path.
- Choose a source based on adopter need and verifiable authorized exports. Documentation about importing data into one platform does not establish an export path from it.
- If an authorized, representative source export is unavailable, record the evidence gap and request a fixture rather than guessing at undocumented schema details.

## Relevant Files
- docs/Architecture.md
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- TBD

## Progress Log
- 2026-12-13: Reframed the assessment around selecting and mapping an initial community import source rather than presuming one platform.
- 2026-12-13: Ticket created.
