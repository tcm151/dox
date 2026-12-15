# Ticket 0168: Refine Dark-Mode Semantic Colors

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Refine dark-mode semantic colors and keep primary, secondary, and neutral contrast palettes independently configurable. Give semantic colors intentional light/dark roles rather than simply darker shades, using the chosen main/alternate model.

## Requirements
- [x] Default light and dark modes use explicit, intentional mappings for semantic colors and interactive states; dark mode does not rely only on darkening the light-mode colors.
- [x] The main/alternate proposal for link, info, success, warning, and danger is evaluated and documented; administrators can configure both values independently.
- [x] Existing appearance settings are preserved or migrated; the known low-contrast default pairs are documented and accepted for this iteration.
- [x] Tests cover settings defaults, validation, persistence, runtime color application, and representative light/dark interactive states.
- [x] Primary and secondary shades are derived from their own configured colors; neutral surfaces use only the light/dark contrast palette.

## Tasks
- [x] Compare current light and dark semantic colors across representative feeds, content metadata, buttons, and status tags.
- [x] Define intended light/dark mappings and decide whether each semantic role needs separate main and alternate colors.
- [x] Implement the chosen color model in appearance settings, runtime CSS properties, schema/defaults, and migration behavior.
- [x] Add focused tests for settings behavior and rendered colors in both modes.
- [x] Validate the updated defaults and custom colors in the browser, then update related documentation.
- [x] Keep primary/main, secondary/accent, light/dark contrast, and semantic main/alternate roles independent.
- [x] Derive primary and secondary shades without blending them with light/dark values; move neutral surfaces to neutral shades.
- [x] Add browser regressions proving changes to one palette do not alter the others.
- [x] Validate representative light and dark interfaces and run the complete test suite.

## Notes
- Related to Ticket 0157; its appearance settings provide the configuration foundation for this work.
- Administrators configure a main and alternate value for link, info, success, warning, and danger. Pair these roles only when the main color is used on its alternate surface; standalone text, borders, and focus indicators on regular surfaces use the main value in both modes.
- The alternate defaults preserve the existing light-mode surface colors. Their low contrast against the main colors is accepted for this iteration; do not silently change the defaults.
- Secondary buttons, tags, and reply-to headers use secondary text on a mode-aware neutral `light-2` surface at rest and the secondary fill with computed light/dark contrast text on hover. Selected buttons retain the filled state and show an inset contrast border on hover. Form tips use the neutral `light-4` shade in light mode and `dark-4` in dark mode.
- In dark mode, boxes use neutral `light-3`, distinct from the `light-1` page background and `light-2` secondary tag surface.
- Primary is the main color, secondary is the accent, and light/dark are neutral contrast colors. Keep these palettes independent; semantic colors retain their own main/alternate pairs for their contrast roles.

## Relevant Files
- app/assets/scss/_colors.scss
- app/assets/scss/_defaults.scss
- app/assets/scss/_elements.scss
- app/app.vue
- app/error.vue
- app/components/form/Autocomplete.vue
- app/components/form/MarkdownEditor.vue
- app/components/form/Toggle.vue
- app/components/lists/ReportQueue.vue
- app/components/lists/Tree.vue
- app/components/system/Hints.client.vue
- app/components/system/MediaUploader.vue
- app/components/system/previews/LinkPreview.vue
- app/components/system/previews/PostPreview.vue
- app/components/system/previews/PreviewShell.vue
- app/components/system/tags/Tag.vue
- app/components/text/Codeblock.vue
- app/components/visualizers/ImageSlideshow.vue
- app/components/visualizers/ThreadImages.vue
- app/pages/developer/query.vue
- app/pages/admin/settings.vue
- app/pages/editor/link.vue
- app/pages/editor/post.vue
- app/pages/gallery/[id].vue
- app/pages/link/[id].vue
- app/pages/post/[id].vue
- app/pages/thread/components/ThreadChain.vue
- app/pages/unavailable.vue
- app/utils/settings.ts
- docs/API.md
- docs/Roadmap.md
- shared/types/index.ts
- server/api/admin/settings/[id]/update.ts
- server/assets/schema.surql
- server/assets/migrations/2026.8.1.surql
- server/utils/repos/SettingsManager.ts
- tests/parallel/admin-settings.browser.test.ts
- tests/parallel/content-responsive.browser.test.ts
- tests/parallel/developer-query-history.browser.test.ts
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/feed-home.browser.test.ts
- tests/parallel/feed-posts.browser.test.ts
- tests/parallel/navigation.browser.test.ts
- tests/sequential/18-settings.server.test.ts

## Progress Log
- 2026-12-14: Adjusted dark-mode box surfaces to distinguish them from the page background and secondary metadata tags; typecheck and focused admin-settings browser regressions passed.
- 2026-12-14: Extended the secondary interaction pairing to generic buttons, reply-to headers, and button-like filters; preserved rounded preview corners and updated browser regressions. Typecheck passed; browser tests were not run.
- 2026-12-14: Kept primary/main and secondary/accent palettes independent from light/dark neutral surfaces; primary and secondary states derive from their own configured colors. Added cross-palette browser coverage, checked the shared settings page in both modes, and passed `yarn.cmd typecheck` and `yarn.cmd test` (689/689).
- 2026-12-14: Completed configurable semantic color pairs, mode-specific standalone link/focus colors, dark-mode secondary hover/tag states, and readable form tips. Updated API and roadmap documentation. `yarn.cmd typecheck`, focused browser checks, and `yarn.cmd test` (689/689) passed; work is complete for package version `2026.8.1` and has not yet been released.
- 2026-12-14: Selected as a `2026.8.1` follow-up candidate; begin by comparing current light and dark semantic colors on representative screens.
- 2026-12-03: Ticket created.
