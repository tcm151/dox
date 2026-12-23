# Ticket 0271: Customize Publication Branding and Subscriber Prompts

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Let administrators change the publication's name, description, and newsletter prompt from Publication > Profile > Edit without editing templates or deployment files.

## Requirements
- [x] An administrator can edit and save the publication's display name and optional Markdown description. The saved details appear on the editorial homepage and Publication feed without changing the publication's identity, contributors, or posts.
- [x] An administrator can show or hide the newsletter prompt and customize its heading and message. A visible prompt reflects whether signup is available and does not collect email addresses while signup is disabled.
- [x] Publication-specific branding can be changed without replacing the installation's name, theme, or social preview settings. Unset optional fields use the documented defaults, and administrators can clear their overrides.
- [x] Only administrators can save publication settings. Public pages expose only the approved display fields and continue to respect existing private-site rules.

## Tasks
- [x] Inventory current publication copy and branding. Agree on the first set of fields, character limits, defaults and reset behavior, and whether to include a separate tagline, masthead image, or button label.
- [x] Add an authorized update workflow and a Publication settings form. Reuse the existing description field and Markdown editor.
- [x] Render the saved options on the affected publication surfaces. Keep newsletter availability and the signed-in alert bell independent of the prompt's display settings.
- [x] Add functional coverage for save and reload, clearing overrides, prompt visibility and unavailable signup, and denied updates. Document the controls for operators.

## Notes
- Ticket 0240 established the single-publication record and contributor workflow. Editing the existing description was outside that ticket's scope.
- Ticket 0248 supplies the editorial homepage and newsletter prompt. Ticket 0163 owns newsletter signup, consent, sending, and unsubscribe. Ticket 0037 owns signed-in post alerts.
- Ticket 0258 owns the choice of site homepage. Tickets 0254 and 0261 own installation-wide branding and social previews. This ticket configures publication presentation, not arbitrary HTML or CSS.
- The first release is text-only: no masthead image, tagline, or custom button label. The optional newsletter prompt appears with stories on the editorial homepage, not on the Publication feed.

## Relevant Files
- app/pages/publication/profile/editor.vue
- app/pages/index.vue
- app/pages/feed/publication.vue
- app/components/form/MarkdownEditor.vue
- server/api/admin/publication/
- server/api/publication/index.ts
- server/utils/repos/PublicationManager.ts
- shared/types/index.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-23: Pipeline 75 passed the migration and branding API tests and both restored publication browser tests on `65232863`. The browser tests verified the revised setup and editor flow, branding on both public surfaces, prompt visibility, disabled signup, alert independence, and private-site access. The only CI failures were stale Admin Settings navigation assertions.
- 2026-12-23: Pipeline 73 passed the migration, branding API, post alert, and original publication browser coverage, including private-site access. The sequential server coverage also passed in Pipeline 74, which did not include the publication browser tests.
- 2026-12-22: Moved the branding form to Publication > Edit. Profile now handles setup and shows the saved branding. CI is pending.
- 2026-12-22: Approved the prompt schema. Added the admin branding form, update route, public display, and regression tests. Reviewed in source; CI is pending.
- 2026-12-22: Ticket created.
