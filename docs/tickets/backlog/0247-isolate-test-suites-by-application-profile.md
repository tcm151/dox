# Ticket 0247: `Isolate Test Suites by Application Profile`

## Status
- State: `Deferred`
- Priority: `Medium`
- Next: `Define profile-specific test commands and isolation boundaries.`

## Goal
Run the automated suite against isolated app instances configured for the Classic Forum, Discussion Threads, and Personal Blog profiles, so profile settings and test mutations cannot interfere with one another. Provide a separate all-capabilities testing profile for integration coverage across supported features.

## Requirements
- [ ] The runner can select and run each of the three product-profile suites independently, with each app instance using its own application settings, database, and media directory.
- [ ] Each product-profile suite starts with settings matching its named profile and does not share mutable app state or test resources with another profile suite.
- [ ] A test-only profile enables all currently supported application capabilities and has its own isolated app instance for cross-feature integration tests.
- [ ] Integrations that could contact external services use test-mode configuration or mocks; the testing profile does not require live payment or email credentials.
- [ ] Test documentation explains profile selection, isolation, and which coverage belongs in each profile suite.

## Tasks
- [ ] Define the profile identifiers, baseline settings, suite boundaries, and runner commands.
- [ ] Extend the test runner to initialize and clean up isolated app instances for selected profile suites.
  - [ ] Give each profile its own temporary database and media directory.
  - [ ] Apply the matching profile settings before its test setup and verify the resulting baseline.
  - [ ] Preserve independent execution when running one profile or the complete profile suite.
- [ ] Move or classify existing tests into the appropriate Classic Forum, Discussion Threads, Personal Blog, or all-capabilities integration suite.
- [ ] Add integration coverage that exercises supported features together under the testing profile.
- [ ] Update testing and contributor documentation with the new commands and profile responsibilities.

## Notes
- Keep the testing profile test-only; do not add it as a user-selectable setup-wizard profile or persist a testing discriminator in application settings.
- The all-capabilities profile should enable currently supported functionality without treating unfinished features as supported.
- Ticket 0169 established the existing test-runner phases and suite organization.

## Relevant Files
- scripts/test-runner/
- tests/sequential/
- tests/parallel/
- tests/utils/
- app/utils/wizard.ts
- package.json
- .github/skills/testing/SKILL.md
- docs/Contributing.md

## Progress Log
- 2026-12-15: Ticket created.
