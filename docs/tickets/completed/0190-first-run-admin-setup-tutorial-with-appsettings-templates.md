# Ticket 0190: `First-Run Admin Setup Tutorial With AppSettings Templates`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Guide administrators through configuring the site with a short, skippable setup tutorial and built-in profiles for common community use cases. Profiles are reviewable patches to existing AppSettings, not a separate settings system, and all settings remain editable afterward.

## Requirements
- [x] The tutorial opens for administrators when `appSettings.admin.setup` is `false`; completion or skipping persists across sessions, and any administrator can reopen it later.
- [x] The administrator can review and select built-in community forum, conversation-first, and publication-first profiles, each describing the supported settings it changes.
- [x] Applying a profile previews its declared changes and saves valid AppSettings through the existing settings workflow; it changes only those values, preserves unrelated custom settings, and leaves the full settings editor available.
- [x] Profiles do not add a persisted use-case/template discriminator, configure installation secrets, or overwrite account data or published content.
- [x] Private access and paid memberships are separate, explicit opt-in choices rather than implicit profile defaults; access changes clearly explain their effects and require confirmation.
- [x] A publication-first profile does not imply admin-curated newsletter sending before that workflow is available.
- [x] Server and browser tests cover bootstrap-admin eligibility, template application, custom-setting preservation, and skip/completion persistence.

## Tasks
- [x] Define the first-run trigger and persistence behavior, and document each profile's description and exact AppSettings changes.
- [x] Define how separate private-access and paid-membership choices are presented, including confirmations and any required setup prerequisites.
- [x] Implement the admin setup tutorial with template review, apply, skip, and reopen paths.
- [x] Add focused coverage for first-run visibility, template settings, preserving unrelated values, and repeat visits after skipping or completion.
- [x] Document the setup tutorial, profile capabilities, and the distinction between publication mode and email newsletter sending.

## Notes
- Profiles are curated patches to supported AppSettings values. They should not create a new persisted use-case mode or configure deployment-level settings such as secrets and payment-provider credentials.
- `appSettings.admin.setup` is a global completion flag, not a bootstrap-account eligibility marker. A value of `false` opens the tutorial at startup; completing or skipping sets it to `true`.
- Private access and paid memberships are opt-in capabilities, not defaults implied by a community profile. Private-access changes can restrict site visibility; payment and membership setup may have prerequisites beyond AppSettings.
- Ticket 0163 tracks admin-curated newsletter issues. Publication mode is distinct and does not imply that email newsletter sending is available.
- Ticket 0164 is new-member topic onboarding; this ticket covers initial site configuration by the default administrator.

## Relevant Files
- app/app.vue
- app/components/admin/SetupTutorial.vue
- app/pages/admin/settings.vue
- app/utils/settings.ts
- app/utils/wizard.ts
- docs/API.md
- docs/Quickstart.md
- server/api/admin/settings/[id]/setup/complete.post.ts
- server/api/admin/settings/[id]/update.ts
- server/assets/migrations/2026.8.1.surql
- server/assets/schema.surql
- server/utils/repos/SettingsManager.ts
- shared/types/index.ts
- tests/sequential/01-migrations.server.test.ts
- tests/sequential/18-settings.server.test.ts
- tests/sequential/38-admin-setup.browser.test.ts

## Progress Log
- 2026-12-16: Documented setup and profiles; verified non-admin visibility/completion, profile patch previews and preservation, and skip/reopen in browser/server tests. `yarn.cmd test` passed (691/691).
- 2026-12-15: Replaced first-run-only persistence with a global `appSettings.admin.setup` flag; schema and migration approved.
- 2026-12-15: Clarified profile boundaries, opt-in access and membership choices, and the distinction between publication mode and newsletter sending.
- 2026-12-04: Ticket created.
