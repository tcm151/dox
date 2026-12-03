# Ticket 0157: Global Appearance Customization

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Allow administrators to customize the site's global colors and default light/dark mode without editing source styles. Font customization is deferred.

## Requirements
- [x] Authorized administrators can configure supported global colors through the settings interface.
- [x] Appearance settings are validated, persisted, and applied consistently to all users, including after reload; defaults remain in effect when no custom values are set.
- [x] Administrators can set the default color mode and allow signed-in users to save a light/dark preference or inherit the site default.
- [x] Invalid appearance values are rejected, and calculated shades update from valid base colors.
- [x] Focused tests cover authorization, validation, persistence, and application of the configured appearance.
- [x] Secondary interactive states use consistent regular/inverted shades and foregrounds across feed sorting and metadata.
- [x] Primary hover retains a light foreground and closely matches its previous default appearance.
- [x] Explore stylized palettes through App Settings on representative pages and restore the existing default color values afterward.
- [x] Review the default dark-mode appearance and record observations without changing default color values.
- [x] Try a theme-inspired palette that departs from conventional semantic color meanings, compare its rendered result, and preserve the current defaults.

## Tasks
- [x] Define CSS custom properties for configurable semantic colors and neutral bases, with Sass fallbacks and calculated shades.
- [x] Convert Sass color references to matching CSS custom properties; keep breakpoints and other non-color Sass variables unchanged.
- [x] Define configurable semantic color defaults and strict hex validation.
- [x] Extend the app settings contract and server-side validation and persistence for appearance colors.
- [x] Add configurable light/dark neutral bases and derive their shades from the selected base colors.
- [x] Rename neutral tokens to light/dark and audit foreground/background use across the app.
- [x] Add synchronized native color pickers and editable hex fields; apply configured colors through the global styles.
- [x] Add admin-controlled light/dark mode defaults and optional per-account mode preferences.
- [x] Add focused tests for authorization, invalid values, persistence, defaults, and global application.
- [x] Compare alternate admin-configured palettes across feeds, the editor, and settings forms.
- [x] Review default dark-mode surfaces and controls on Home and the post editor; record observations without changing defaults.
- [x] Try a cyberpunk palette through App Settings, compare its rendered results, and restore the original global values.
- [x] Standardize secondary regular/inverted states for interactive controls, feed sorting, and content metadata.
- [x] Audit remaining link and icon hover colors for theme consistency.
- [x] Align reply previews, post reply-to asides, comment surfaces, and mixed feed preview widths with the theme.
- [x] Run the full test suite and production build; resolve the narrow-viewport feed sorting bounds failure.

## Notes
- Initial scope is site-wide colors and font managed by administrators; per-user color palettes, custom CSS, and arbitrary per-component styling are out of scope. Users may save only a light/dark mode preference when administrators enable switching.
- Neutral CSS properties use the `$dark-*` and `$light-*` names, with configurable `dark` and `light` bases. Derived shades use `color-mix()`; administrators configure base colors, not each shade.
- Administrators configure semantic colors `primary`, `secondary`, `link`, `info`, `success`, `warning`, and `danger`, plus neutral bases; font customization remains deferred.
- Default light- and dark-mode colors remain unchanged. Palette experiments are temporary; do not replace defaults without explicit approval.
- Palette trials: an earthy editorial set and a violet/teal jewel-tone set were saved temporarily and compared on Home, the post editor, and Appearance settings. Neither was adopted; the original settings were restored.
- Cyberpunk trial: primary `#B100FF`, secondary `#E8FF00`, light `#F4E9FF`, dark `#170B2E`, link `#FF2DAA`, info `#00F0FF`, success `#7A00FF`, warning `#00A8FF`, and danger `#D9FF00`. Success, warning, and danger intentionally used unconventional hues; the palette was compared on Home and Admin Appearance, then reverted.
- Secondary interactive states use `secondary-2` and `secondary-3`: regular controls use the lighter shade at rest and the medium shade when active; inverted metadata uses the medium shade at rest and the lighter shade on hover.
- The local preview currently has a pink-princess palette saved in App Settings: primary `#D63384`, secondary `#F472B6`, light `#FFF0F6`, dark `#3B1D37`, link `#C026D3`, info `#8B5CF6`, success `#EC4899`, warning `#FBBF24`, and danger `#BE185D`. Repository defaults remain unchanged.
- Theme exploration may use unconventional semantic hues for visual effect; it is temporary experimentation, not a change to the default palette.
- Baseline dark mode shows brighter card/editor surfaces against the page background and saturated semantic controls. This is a review observation, not a request to change defaults.
- Emit the root properties once from `global.scss`: Nuxt injects the colors module into component Sass styles, so emitting rules directly from `_colors.scss` would duplicate them.
- Coordinate localized settings labels with Ticket 0156; localization is related work, not a prerequisite.

## Relevant Files
- app/pages/admin/settings.vue
- app/app.vue
- app/utils/settings.ts
- app/assets/scss/global.scss
- app/assets/scss/_colors.scss
- tests/sequential/19-settings.server.test.ts
- tests/sequential/20-threads.server.test.ts
- tests/parallel/settings.browser.test.ts
- tests/parallel/http-errors.browser.test.ts
- tests/parallel/content-responsive.browser.test.ts
- tests/parallel/editing.browser.test.ts
- tests/parallel/feed.browser.test.ts
- app/assets/scss/_defaults.scss
- app/components/lists/Feed.vue
- app/components/system/previews/PostPreview.vue
- app/pages/post/[id].vue
- app/pages/post/components/CommentSection.vue
- app/pages/thread/components/ThreadReply.vue
- server/api/admin/settings/[id]/update.ts
- server/assets/schema.surql
- server/assets/migrations/2026.6.8.surql
- server/utils/SettingsManager.ts
- server/utils/repos/UserSettingsManager.ts
- shared/types/index.ts

## Progress Log
- 2026-12-03: Fixed narrow-viewport feed sorting overflow by hiding sort labels in compact mode while preserving accessible button names; added responsive bounds and name regressions. `yarn.cmd typecheck`, `yarn.cmd test` (360/360), and `yarn.cmd build` passed.
- 2026-12-03: Fixed final theme mismatches in reply-to foregrounds, thread-reply metadata, the comment panel surface, and feed preview widths. Focused content-responsive and editing tests, typecheck, and production build pass; full suite reports 96 passed and one narrow-viewport feed sorting bounds failure.
- 2026-12-03: Audited remaining interactive color states; footer links now use the configured link shade on hover and developer query-history actions use the shared secondary hover colors. Focused developer/navigation browser tests and typecheck pass; the feed browser file still fails its narrow-viewport sort-button bounds assertion.
- 2026-12-03: Matched feed sorting and metadata colors to the production secondary shades, standardized regular/inverted states, restored the primary hover foreground, and saved a pink-princess palette in local settings; repository defaults remain unchanged.
- 2026-12-03: Tried a cyberpunk palette with intentionally non-semantic accent colors on Home and Admin Appearance; restored all original global color values.
- 2026-12-03: Added theme-inspired, intentionally non-semantic palette exploration to the remaining scope; current default values remain unchanged.
- 2026-12-03: Tested earthy editorial and jewel-tone palettes through local App Settings and restored the original values. Reviewed baseline dark mode across Home and the post editor; no default color values were changed.
- 2026-12-02: Added configurable light/dark defaults and per-account mode preferences, including migration, validation, UI, and browser/server coverage. Reduced repeated palette-test saves and replaced a fixed three-second hint wait with a short configured duration; final validation and palette review remain.
- 2026-12-02: Added configurable light/dark neutral bases, derived neutral shades, migrated all app consumers, improved accent foreground contrast, and grouped synchronized native color pickers with editable hex fields. Server and focused browser tests pass; final full validation remains.
- 2026-12-02: Completed Sass color-consumer conversion and wired semantic color settings through app settings, runtime CSS properties, Admin color pickers, and primary-colored dark navigation surfaces. Added API validation/persistence, runtime application, and threshold-side-effect coverage; focused integration validation remains.
- 2026-12-02: Added root CSS custom properties using the existing Sass color-token names, with current Sass-derived fallback values and runtime `color-mix()` shades. Existing Sass variables and consumers remain unchanged; next is converting color references.
- 2026-11-30: Ticket created.
