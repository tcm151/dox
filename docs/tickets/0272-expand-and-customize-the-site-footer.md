# Ticket 0272: Expand and Customize the Site Footer

## Status
- State: Planned
- Priority: Medium
- Next: Audit the available public destinations and propose a default quick-link set and compact and expanded footer layouts.

## Goal
Make the shared footer more useful for visitors and let administrators configure its layout and quick links without editing templates.

## Requirements
- [ ] Administrators can choose a compact or expanded footer layout, show or hide built-in quick links, and add, edit, remove, and reorder custom links.
- [ ] The expanded footer offers useful shortcuts to existing destinations. Built-in links are shown only when the corresponding page or feature is available to the viewer.
- [ ] Custom links have nonempty labels and validated destinations. Saving invalid data leaves the previous configuration intact, and non-administrators cannot change it.
- [ ] Sites without a saved footer configuration keep About, Contact, and the ClassicForum attribution. Administrators can restore the defaults.
- [ ] The shared footer remains keyboard accessible and fits on phones and desktops, with no duplicate footer on feed routes. Footer links do not change destination access rules.

## Tasks
- [ ] Define the built-in links, display options, and default order. Check which shortcuts make sense in Classic Forum and publication mode, including when Classic Feed is disabled.
- [ ] Add validated footer settings and editing controls to Admin Settings. Define the allowed internal paths and external URL schemes.
- [ ] Update the shared footer to render the selected layout and link order in both the default layout and feed routes. Preserve the existing site attribution.
- [ ] Add functional coverage for saving and restoring settings, link validation, and feature-gated visibility. Check the layouts at phone and desktop widths and document the operator controls.

## Notes
- Ticket 0249 restored footer access on feed and other browsing routes. Reuse the shared `SiteFooter` rather than adding another footer.
- Ticket 0254 established the ClassicForum attribution. Ticket 0271 covers publication-specific masthead and newsletter messaging, not the shared footer.
- Use structured links and layout options, not arbitrary HTML or CSS.

## Relevant Files
- app/components/navigation/SiteFooter.vue
- app/layouts/default.vue
- app/pages/feed.vue
- app/pages/admin/settings.vue
- shared/types/index.ts
- server/utils/repos/SettingsManager.ts
- tests/parallel/navigation.browser.test.ts
- tests/parallel/admin-settings.browser.test.ts

## Progress Log
- 2026-12-22: Ticket created.
