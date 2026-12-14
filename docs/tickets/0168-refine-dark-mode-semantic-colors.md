# Ticket 0168: Refine Dark-Mode Semantic Colors

## Status
- State: In Progress
- Priority: High
- Next: Compare the current light and dark semantic colors on representative screens.

## Goal
Review and refine the default dark-mode palette so semantic colors have intentional light/dark roles rather than simply darker shades. Evaluate whether link, info, success, warning, and danger need separately configurable main and accent colors, then implement the chosen model.

## Requirements
- [ ] Default light and dark modes use explicit, intentional mappings for semantic colors and interactive states; dark mode does not rely only on darkening the light-mode colors.
- [ ] The main/accent proposal for link, info, success, warning, and danger is evaluated and documented; if adopted, administrators can configure both values independently.
- [ ] Existing appearance settings are preserved or migrated when the color model changes, and both modes retain readable foreground/background contrast.
- [ ] Tests cover settings defaults, validation, persistence, runtime color application, and representative light/dark interactive states.

## Tasks
- [ ] Compare current light and dark semantic colors across representative feeds, content metadata, buttons, and status tags.
- [ ] Define intended light/dark mappings and decide whether each semantic role needs separate main and accent colors.
- [ ] Implement the chosen color model in appearance settings, runtime CSS properties, schema/defaults, and migration behavior as needed.
- [ ] Add focused tests for settings behavior and rendered colors in both modes.
- [ ] Validate the updated defaults and custom colors in the browser, then update related documentation.

## Notes
- Related to Ticket 0157; its appearance settings provide the configuration foundation for this work.
- Current settings expose one base color each for link, info, success, warning, and danger. The stylesheet derives light/dark variants from those bases and swaps the variants in dark mode.
- Preserve the existing custom color settings when changing the model; derived shades should prioritize readable contrast and intentional mode mappings.

## Relevant Files
- app/assets/scss/_colors.scss
- app/assets/scss/_elements.scss
- app/app.vue
- app/pages/admin/settings.vue
- app/utils/settings.ts
- shared/types/index.ts
- server/api/admin/settings/[id]/update.ts
- server/assets/schema.surql
- server/assets/migrations/2026.6.8.surql
- server/utils/repos/SettingsManager.ts
- tests/parallel/settings.browser.test.ts
- tests/sequential/19-settings.server.test.ts

## Progress Log
- 2026-12-14: Selected as a `2026.8.1` follow-up candidate; begin by comparing current light and dark semantic colors on representative screens.
- 2026-12-03: Ticket created.
