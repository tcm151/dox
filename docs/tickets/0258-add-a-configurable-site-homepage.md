# Ticket 0258: Add a Configurable Site Homepage

## Status
- State: Planned
- Priority: Medium
- Next: Define the homepage options and which HTML is allowed on a custom page.

## Goal
Let administrators choose what visitors see at `/`. A site can keep its current feed landing, show its publication homepage, or serve a custom page for welcomes, onboarding, or other information.

## Requirements
- [ ] An administrator can save or change the homepage in Admin Settings without editing deployment files. Existing sites keep their current feed landing until an administrator selects another option.
- [ ] Direct visits and site Home links show the selected publication or custom page at `/` without redirecting through `/feed`. The publication option uses the existing publication homepage and falls back to the current feed landing when publication mode is disabled.
- [ ] Administrators can publish a custom welcome or information page with supported HTML formatting. Scripts and other executable markup must not run in the forum's origin.
- [ ] Changing the homepage does not bypass private-site access rules or change which feed pages are available. Switching back restores the current feed landing.

## Tasks
- [ ] Define and validate the homepage setting, including the default for existing installations and the custom content format.
- [ ] Add the controls to Admin Settings and route `/` and Home links through the selected homepage. Reuse the existing publication view.
- [ ] Add focused coverage for saving and switching options, direct visits to `/`, HTML safety, and signed-out visits to a private site. Document the settings and supported markup.

## Notes
- Ticket 0240 supplied the existing publication view. Coordinate with Ticket 0248 so its proposal to hide feed subtabs uses the same homepage routing; hiding feed subtabs is not part of this ticket.

## Relevant Files
- app/middleware/homePage.global.ts
- app/middleware/privateAccess.global.ts
- app/pages/admin/settings.vue
- app/pages/feed/home.vue
- app/components/lists/PublicationHome.vue
- shared/types/index.ts
- server/assets/schema.surql
- server/utils/repos/SettingsManager.ts
- docs/Support.md
- tests/parallel/navigation.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts

## Progress Log
- 2026-12-17: Ticket created.
