---
name: styling-conventions
description: "Use whenever implementing, editing, refactoring, or reviewing ClassicForum UI markup, page or layout structure, or styling. This includes HTML/HTM, Vue templates and components, files under app/pages/, app/layouts/, and app/components/, and CSS/Sass/SCSS, as well as responsive behavior, spacing, colors, forms, badges, tags, and shared UI utilities. Inspect and reuse existing project components, classes, and responsive patterns before adding custom styling."
argument-hint: "Optional focus: page layout, component styling, forms, responsive behavior, or shared utilities"
---

# ClassicForum Styling Conventions

Use this skill to follow patterns already present in ClassicForum. It describes the current implementation, not a separate design system. When a rule is unclear or a component has a local pattern, inspect the nearest related component and the SCSS partial that owns the shared behavior.

## Workflow

1. Read the target UI source (HTML, Vue, page/layout, or stylesheet) and nearby examples; identify existing reusable components and shared classes for the UI being changed.
2. Check the stylesheet that owns those classes and search for an existing utility or component API before writing replacement markup or styles.
3. Prefer shared components and semantic classes (for example, `Tag` for labels and badges) over recreating their structure. Use layout, spacing, color, radius, and breakpoint utilities where they fit.
4. Add component-scoped SCSS only for behavior the shared API does not cover, such as a component-specific overlay position. Keep custom styles limited to that behavior.
5. Follow nearby markup and responsive patterns. Check the rendered UI at relevant viewport sizes when changing layout.

## UI Copy

- Use Title Case for app-written headings, dialog titles, buttons, tabs, menu items, and form labels. Capitalize the first and last words and all major words; lowercase articles, coordinating conjunctions, and short prepositions in the middle. Examples: "Page Not Found", "Resolve Without Debit", and "Apply and Finish".
- Keep Admin Settings field labels lowercase. Its headings, dialog titles, and buttons still use Title Case.
- Use sentence case for body copy, help text, and full-sentence messages. Preserve the casing of user-generated text, brand names, and acronyms.
- Write the intended casing in the label itself, not with CSS text transforms. Keep accessible labels and any tests that assert them in sync.
- Use headings and control labels to explain the page first. Add body copy when it explains a constraint, an unexpected state, or what to do next, not just to repeat what the page already shows.

## Markup And Page Layout

- Use semantic elements for their structural role: `main`, `section`, `article`, `header`, `footer`, `nav`, and `aside` are common in templates.
- The default layout already supplies `main.page`; pages commonly place their content in an `article` or `section` within it. See `app/layouts/default.vue` and `app/pages/admin/reports.vue`.
- Lists commonly use a `section` with `column` and a gap utility, then one repeated semantic item per record. Feed and preview components show established examples.
- Prefer the existing layout classes over one-off flex declarations. Add wrappers when they establish structure or contain a real styling responsibility, not just to mirror the DOM hierarchy.

## Page Layout Patterns

- Standalone pages, including children of tabbed page groups, commonly use `<article class="content-width column g-2 p-4">`. Add a page-specific root class only when scoped styles need one.
- Put a page title and its actions in `<header class="row wrap inline between g-2">`; use `ButtonSpinner` with the established `primary` variant for refresh actions. Keep related actions grouped in a row.
- Tab-group parents own their navigation with `PagedTabstrip`; child pages render only their content. Follow the group's existing `<div class="page column inline tabbed-content">` wrapper rather than rebuilding tabs in each child.
- Use peer tabs for distinct workflows. Keep substantial create/edit forms on a dedicated route reached from the overview or list, not in a peer Edit tab. Provide a clear way back. Keep compact secondary forms inline and reveal them from their action when users don't need them open by default. See `app/pages/publication/profile/`, `app/pages/publication/contributors.vue`, and `app/pages/store/products/`.
- When a workspace needs a record before its other pages can work, send users to setup in the editor rather than repeating setup prompts on each tab. After creation, open the overview.
- Give groups with different jobs their own boxes. For example, put summary totals in one section and the sortable list in another. Keep the sort control with the list it changes; see `app/pages/publication/analytics.vue`.
- Repeated data lists commonly use a boxed list such as `class="box column g-2 p-3"` with semantic `ul`/`ol` and `li` elements. For simple management rows, let the main `UserTag`/`TopicTag` content flex and keep trailing icon actions compact with `Tag`; give icon-only actions an accessible label.
- Keep entries with nested complaints, history, or inline action forms in a per-item `article.box` with clearly grouped sections and nested lists. Do not flatten a review queue into the same row pattern used for simple lists; see `app/components/lists/ReportQueueItem.vue`.
- Keep loading, error, and loaded-empty states distinct. Use `StatusBanner` for datasource or page availability messages with `{ message, color, role }`; use `info` with `role="status"` for loading or neutral availability, and `danger` with `role="alert"` for errors. Keep retry/action controls separate because `StatusBanner` renders only its message. Use a feed/list's built-in state UI or the shared `box empty-state` pattern for loaded-empty results, and show those only after a successful load.
- Reserve split panes for workspaces or sectioned settings where the panels have independent content. Keep overflow and minimum-height rules scoped to that layout and stack panes at an existing breakpoint; see `app/pages/developer/query.vue` and `app/pages/admin/settings.vue`. Do not use these specialized layouts as templates for ordinary content pages.

## Layout Utilities

Defined in `app/assets/scss/_layout.scss`:

- `.row` and `.column` are flex containers, both defaulting to `nowrap`.
- `.row.wrap` wraps its flex items and also sets `white-space: nowrap`; account for that when it contains text that needs to wrap.
- `.row.fill` sets `flex-grow: 1` on each direct child, equivalent to applying `.f-1` to every child.
- `.center` centers on both axes; `.inline` aligns items; `.block`, `.between`, `.around`, `.start`, `.end`, and `.stretch` set justification behavior. These modifiers apply to `.row` and `.column` as defined in the partial.
- `.grid` creates a grid container; `.grid.center` centers its content.
- `.f-0` through `.f-9` and `.f-max` set `flex-grow`. `.b-*` utilities set flex basis. `.br-none`, `.br-small`, `.br-medium`, and `.br-large` set border radius.

Spacing utilities are generated in `app/assets/scss/_spacing.scss`:

- Use `.g-*`, `.gr-*`, and `.gc-*` for gap, row gap, and column gap.
- Use `.m-*` and `.p-*` for margin and padding. Directional forms include `.mt-*`, `.pr-*`; axis forms include `.mx-*`, `.py-*`.
- Use these utilities for margin and padding values represented by the shared size map; do not restate them as CSS declarations. Reserve custom spacing declarations for values the utility scale cannot express.
- The shared size map is `0`, `1`-`8`, and `auto`. Numeric values are `0`, `0.25rem`, `0.5rem`, `0.75rem`, `1rem`, `1.5rem`, `3rem`, `5rem`, and `10rem` for `1`-`8` respectively.

## Shared Elements And Content

Defined mainly in `app/assets/scss/_defaults.scss` and `_elements.scss`:

- `.box` is the common framed surface; `.box.background` uses the shared background color. `.tag` is the common compact label style.
- Color/state classes include `.secondary`, `.primary`, `.positive`/`.success`, `.warning`/`.misleading`, `.negative`/`.danger`, `.topic`/`.link`, and `.info`. Use the established class or component API rather than copying its color declarations.
- Semantic color classes can be combined with `.box` (for example, `.box.info` or `.box.warning`) to give framed status messages the matching semantic foreground and background colors, without semantic color changes on hover. Explicit `.animate` and `.hover-shadow` utilities remain available for intentional interactions.
- Buttons have global base, hover, focus-visible, and disabled behavior. Existing variants include `.small`, `.inverted`, and `.selected`. Use `.button` on anchors, including `NuxtLink`, to apply the shared button styling.
- Use `.field` for form controls so input, textarea, select, placeholder, focus, and disabled styles stay consistent. `.field.row`, `.field.invalid`, and `.field-small` are defined variants.
- For stacked fields, use a boxed column with each caption and control inside `<label class="field g-1">`; `.field` already provides the vertical layout. Use `.field.row` for compact horizontal settings or filter controls; see `app/pages/admin/settings.vue` and `app/pages/feed/search.vue`.
- Prefer `v-model` and explicit `@click` handlers for Save, Create, and similar actions instead of wrapping the fields in an HTML `<form>`. Use `type="button"` for action buttons and validate the bound values before sending the request. See `app/pages/publication/profile/editor.vue` and `app/pages/profile/preferences.vue`.
- Global form defaults reset `fieldset` border, margin, padding, and minimum width in `app/assets/scss/_defaults.scss`; rely on that shared behavior instead of repeating it in page-scoped styles.
- `.content` styles rendered rich text and Markdown; `.content.preview` adjusts its outer spacing. Use these classes on rendered content instead of rebuilding Markdown element styles locally.
- Text helpers include `.text.bold`, `.text.truncate`, `.text.break`, `.text.center`, `.text.left`, `.text.right`, and `.text.capitalize`.
- For familiar UI roles such as badges, labels, and status indicators, inspect and reuse the owning component (such as `Tag`) before hand-writing its markup. Add local styling only for placement or behavior not handled by that component.

## Theme Colors

- Use runtime CSS custom properties derived from `AppSettings.appearance.colors` for app-owned UI colors. Component and shared styles should consume `var(--...)` tokens; Sass color variables in `app/assets/scss/_colors.scss` are compile-time defaults, not runtime-configurable values.
- Keep palette roles independent: primary is the main color, secondary is the accent, and light/dark are neutral contrast colors. Do not blend primary or secondary into the light/dark palette. Use their contrast tokens only on matching filled surfaces.
- On neutral surfaces, use semantic main colors for standalone text, borders, and focus indicators. Pair a semantic main color with its alternate only when the main is used on its matching semantic surface.
- Reuse the shared `.secondary` styling for buttons and tags: secondary text on the neutral `light-2` surface at rest, then secondary fill with `secondary-contrast` text on hover. Preserve the shared selected-button behavior.
- Do not add fixed hex, RGB, HSL, or named color values to app UI styles or import fixed-color third-party themes. Put defaults in `app/utils/settings.ts` and `app/assets/scss/_colors.scss`; derive shades there from configured palette tokens.
- For alpha overlays, derive colors from palette tokens (for example with `color-mix()` and `transparent`). `transparent`, `currentColor`, and `inherit` are appropriate when they express the intended behavior; icons should inherit `currentColor` rather than hard-code fills or strokes.

## Syntax Highlighting

- Use an editor-like token hierarchy: plain identifiers, punctuation, and non-TypeScript symbolic operators use the foreground; comments are muted; control keywords, booleans, HTML tag names, Vue directives, and TypeScript operators (including `await` and `this`) use `danger`; type keywords, types, and null literals use `link`; strings, parameters, and HTML attributes use `warning`; constructors use `link-dark`; functions use `success`; and query variables and fields use `dark-4`.
- Color nested angle brackets, parentheses, square brackets, and braces with a repeating `warning`/`info`/`link` cycle.
- Keep these roles consistent across Highlight.js and Lezer-rendered languages, and style their token classes with runtime palette properties rather than fixed-color themes.

Responsive breakpoints live in `app/assets/scss/_colors.scss`. Reuse its `$bp-*` Sass variables instead of introducing near-duplicate breakpoint values. The current breakpoints are `$bp-compact` (400px), `$bp-mobile` (425px), `$bp-mobile-wide` (500px), `$bp-tablet` (600px), `$bp-laptop` (800px), and `$bp-desktop` (1000px).

Use a container query when the content area's width, rather than the viewport, determines whether sections fit side by side. Start with a readable stacked layout and keep the same reading order as columns are added. See the editorial homepage in `app/pages/index.vue`.

## Component SCSS

- Shared rules are forwarded through `app/assets/scss/global.scss`. Put a rule there only when it is genuinely shared across the application or owns global rendered content.
- Most Vue components use `<style scoped lang="scss">`. Nest selectors under a meaningful component root class to keep component styling contained; see `app/components/system/previews/ThreadPreview.vue`.
- Use one concise, meaningful root class for component-specific styles, then nest short child selectors beneath it instead of repeating the root prefix in every class name.
- Prefer semantic HTML elements for content structure, such as `article` for a standalone post, `section` for a labeled content group, and `footer` for the post's actions or metadata. Use a concise accessible label when a section has no visible heading.
- Shared mixins in `_mixins.scss` include `fit-width($width, $padding)` and the `flex-v`, `flex-vw`, `flex-h`, `flex-hw`, and `shadow` helpers. Page wrappers commonly use `fit-width` to set a maximum content width with side padding.
- Use the existing `$bp-*` tokens for media queries where they fit. Component styles commonly nest media queries under the selector they affect; see `app/components/lists/Feed.vue`.
- Use `:deep(...)` only when scoped styles must reach into a child component, and `:slotted(...)` for slotted content. Existing examples include `app/components/text/Codeblock.vue`, `app/components/lists/Tree.vue`, and `app/components/lists/Feed.vue`.
- Dynamic inline styles are used for runtime values; keep ordinary visual rules in SCSS.

## Source Files

- `app/assets/scss/global.scss`: shared stylesheet entry point and forwarded partials.
- `app/assets/scss/_layout.scss`: flex/grid and flex sizing utilities.
- `app/assets/scss/_spacing.scss`: spacing utility generation and size map.
- `app/assets/scss/_defaults.scss`: base elements, forms, typography, and rendered content.
- `app/assets/scss/_elements.scss`: surfaces, state colors, tags, and tab strips.
- `app/assets/scss/_colors.scss`: color tokens and breakpoints.
- `app/assets/scss/_mixins.scss`: shared SCSS mixins.