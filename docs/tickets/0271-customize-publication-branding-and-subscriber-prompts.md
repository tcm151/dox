# Ticket 0271: Customize Publication Branding and Subscriber Prompts

## Status
- State: Planned
- Priority: Medium
- Next: Define the editable fields and defaults for the publication masthead and newsletter prompt.

## Goal
Let administrators manage their publication's public description, messaging, and branding from Admin > Publication without editing templates or deployment files.

## Requirements
- [ ] An administrator can edit and save the publication's display name and optional Markdown description. The saved details appear on the editorial homepage and Publication feed without changing the publication's identity, contributors, or posts.
- [ ] An administrator can show or hide the newsletter prompt and customize its heading and message. A visible prompt reflects whether signup is available and does not collect email addresses while signup is disabled.
- [ ] Publication-specific branding can be changed without replacing the installation's name, theme, or social preview settings. Unset optional fields use the documented defaults, and administrators can clear their overrides.
- [ ] Only administrators can save publication settings. Public pages expose only the approved display fields and continue to respect existing private-site rules.

## Tasks
- [ ] Inventory current publication copy and branding. Agree on the first set of fields, character limits, defaults and reset behavior, and whether to include a separate tagline, masthead image, or button label.
- [ ] Add an authorized update workflow and a Publication settings form. Reuse the existing description field and Markdown editor.
- [ ] Render the saved options on the affected publication surfaces. Keep newsletter availability and the signed-in alert bell independent of the prompt's display settings.
- [ ] Add functional coverage for save and reload, clearing overrides, prompt visibility and unavailable signup, and denied updates. Document the controls for operators.

## Notes
- Ticket 0240 established the single-publication record and contributor workflow. The admin page can create the publication and manage contributors, but it does not edit the existing description.
- Ticket 0248 supplies the editorial homepage and newsletter prompt. Ticket 0163 owns newsletter signup, consent, sending, and unsubscribe. Ticket 0037 owns signed-in post alerts.
- Ticket 0258 owns the choice of site homepage. Tickets 0254 and 0261 own installation-wide branding and social previews. This ticket configures publication presentation, not arbitrary HTML or CSS.

## Relevant Files
- app/pages/admin/publication.vue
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
- 2026-12-22: Ticket created.
