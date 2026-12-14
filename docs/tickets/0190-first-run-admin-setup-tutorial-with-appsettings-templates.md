# Ticket 0190: `First-Run Admin Setup Tutorial With AppSettings Templates`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define first-run eligibility and persistence.`

## Goal
Guide the bootstrap-created default administrator through configuring a new installation with a short, skippable setup tutorial and built-in AppSettings templates for common community styles such as a general forum, thread-focused community, and newsletter-oriented site. Templates should be starting points, with full settings remaining editable afterward.

## Requirements
- [ ] The tutorial is offered to the bootstrap-created default administrator while first-run setup is incomplete; completion or skipping persists across sessions, and the administrator can reopen it later.
- [ ] The administrator can review and select built-in templates, including agreed forum, thread-focused, and newsletter-oriented profiles, with a clear description of the settings each profile changes.
- [ ] Applying a template saves valid AppSettings through the existing settings workflow, changes only its declared values, and leaves the full settings editor available for customization.
- [ ] Templates configure only supported AppSettings behavior and do not silently overwrite existing custom settings, account data, or published content.
- [ ] Server and browser tests cover bootstrap-admin eligibility, template application, custom-setting preservation, and skip/completion persistence.

## Tasks
- [ ] Define the first-run trigger and persistence behavior, and document the values and descriptions for each initial template.
- [ ] Implement the admin setup tutorial with template review, apply, skip, and reopen paths.
- [ ] Add focused coverage for first-run visibility, template settings, preserving unrelated values, and repeat visits after skipping or completion.
- [ ] Document the startup tutorial and the capabilities covered by each template.

## Notes
- Ticket 0163 tracks the admin-curated newsletter feature. A newsletter-oriented template must not imply that newsletter sending is available before that workflow is implemented.
- Ticket 0164 is new-member topic onboarding; this ticket covers initial site configuration by the default administrator.

## Relevant Files
- app/pages/admin/
- app/pages/admin/settings.vue
- app/utils/settings.ts
- docs/Architecture.md
- docs/Quickstart.md
- server/api/admin/settings/[id]/update.ts
- server/assets/migrations/
- server/assets/schema.surql
- server/utils/repos/SettingsManager.ts
- server/utils/defaultAccount.ts
- shared/types/index.ts
- tests/parallel/settings.browser.test.ts
- tests/sequential/01-default-user.setup.test.ts
- tests/sequential/19-settings.server.test.ts

## Progress Log
- 2026-12-04: Ticket created.
