# Ticket 0157: Global Appearance Customization

## Status
- State: Planned
- Priority: Medium
- Next: Define configurable color tokens, font options, and default appearance.

## Goal
Allow administrators to customize the site's global colors and font so the application appearance can be changed without editing source styles.

## Requirements
- [ ] Authorized administrators can configure supported global colors and font through the settings interface.
- [ ] Appearance settings are validated, persisted, and applied consistently to all users, including after reload; defaults remain in effect when no custom values are set.
- [ ] Invalid appearance values are rejected, and the supported customization preserves readable text contrast.
- [ ] Focused tests cover authorization, validation, persistence, and application of the configured appearance.

## Tasks
- [ ] Define configurable design tokens, supported font options, defaults, and contrast requirements.
- [ ] Extend the app settings contract and server-side validation and persistence for appearance settings.
- [ ] Add administrator controls and apply the configured values through the global styles.
- [ ] Add focused tests for authorization, invalid values, persistence, defaults, and global application.

## Notes
- Initial scope is site-wide colors and font managed by administrators; per-user themes, custom CSS, and arbitrary per-component styling are out of scope.
- Coordinate localized settings labels with Ticket 0156; localization is related work, not a prerequisite.

## Relevant Files
- app/pages/admin/settings.vue
- app/assets/scss/_colors.scss
- app/assets/scss/_defaults.scss
- shared/types/index.ts
- TBD

## Progress Log
- 2026-11-30: Ticket created.
