# Ticket 0139: Improve Mobile Layout and Responsive Sizing

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Make ClassicForum's core workflows usable on phones and other narrow viewports by addressing layout, sizing, and overflow issues without regressing tablet and desktop behavior.

## Requirements
- [x] An approximate ~400 CSS-pixel target and representative routes are documented for responsive validation.
- [x] At the selected small viewports, core pages have no unintended horizontal overflow, clipped content, overlapping controls, or inaccessible primary actions.
- [x] Navigation, feeds, publishing and editing surfaces, settings, and dialogs adapt to narrow layouts while preserving their existing behavior.
- [x] Changes preserve expected layouts at tablet and desktop viewports.
- [x] Focused browser coverage verifies the affected workflows at the selected small viewports.

## Tasks
- [x] Define the minimum supported viewport widths and select representative navigation, feed, publishing, and settings journeys.
- [x] Inspect those journeys at the selected small viewports and record layout defects by impact and owning component.
- [x] Fix high-impact shared sizing and layout problems, then address scoped page-specific issues using existing responsive patterns.
- [x] Add browser regressions for the fixed issues and verify tablet and desktop layouts remain usable.

## Notes
- Target approximately 400 CSS pixels as the minimum; use 390 pixels as a lower-edge regression check and 400 pixels as the baseline. This is a CSS viewport target, not physical-device certification.
- Representative routes include Feed Search/Home and sorting, Post/Link/Thread/Gallery editors, Preferences, Admin Settings, Inbox, and Moderator Topics/Reports/Requests. Feed tabs and sorting, Admin Settings, Profile Preferences, Moderator Topics, and Moderator Reports were checked at 390, 400, 768, and 1280 pixels; Moderator Requests were checked at 390. All editor headers and primary actions were checked at 390 and 400 pixels. The Post Drafts empty state and Moderator report action form were checked at 390 without submitting.
- Inbox notifications were checked at 390 pixels. Its shared default-layout footer now fits at 390, 400, 768, and 1280 pixels; no horizontal overflow remained in these checks.
- Nuxt layouts intentionally center route roots; nested tabbed outlets stretch roots without `.content-width` while preserving the bounded behavior of `.content-width` pages.
- This ticket focuses on responsive layout and sizing, not a general accessibility audit; coordinate related findings with Ticket 0138.
- Feed loading, error, and empty-state behavior is tracked separately in Ticket 0115.
- Build on completed Ticket 0034, which covers editor viewport bounds, rather than duplicating that work.
- Before the shared fix, the feed tab strip clipped at 390 and 320 CSS pixels despite the document width matching the viewport. At 320 pixels, Search could be entirely offscreen and focusing Galleries shifted the surrounding layout. The editor, profile, and admin strips also clipped at one or both widths; recheck them at the selected target.
- Before the shared fix, `/feed/home` at 320 pixels clipped the sort row's Refresh and Top controls. The signed-in navbar and Post editor text area and action buttons stayed within measured horizontal bounds at 390 and 320 pixels. These desktop-browser checks do not establish touch behavior or physical-device support.

## Relevant Files
- app/app.vue
- app/layouts/default.vue
- app/pages/feed.vue
- app/pages/post/[id].vue
- app/pages/link/[id].vue
- app/pages/gallery/[id].vue
- app/pages/post/components/CommentSection.vue
- app/pages/thread/[id].vue
- app/pages/thread/components/ThreadChain.vue
- app/components/lists/Feed.vue
- app/pages/editor/
- app/pages/editor/components/EditorFrame.vue
- app/pages/editor/image.vue
- app/components/form/ContentTagSelector.vue
- app/pages/profile/
- app/pages/admin/settings.vue
- app/components/navigation/PagedTabstrip.client.vue
- app/plugins/directives.ts
- app/components/
- app/assets/scss/
- tests/utils/browser-fixtures.ts
- tests/parallel/
- tests/parallel/editing.browser.test.ts
- tests/parallel/content-responsive.browser.test.ts
- tests/parallel/editor.browser.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-11-28: Checked Post/Link/Gallery detail titles and nested ThreadChain replies at 390, 400, 768, and 1280 pixels with isolated fixtures. A 128-character Link title overflowed; wrapping rules were added to all three detail headings. The responsive browser suite (2 tests) and typecheck passed.
- 2026-11-28: Checked Post details, comments and inline replies, plus Thread details and reply composer at 390, 400, 768, and 1280 pixels using isolated browser fixtures. The page stayed within its viewport and reply actions remained in bounds; composers were cancelled without submitting. The focused editing browser suite (5 tests) and typecheck passed. The shared embedded app's Home feed linked to a post whose local detail route returned "There is nothing here", so it was not treated as a layout finding.
- 2026-11-28: Checked Inbox notifications and moderator role views at narrow widths. Fixed the default-layout footer overflow found in Inbox, rechecked it at 390, 400, 768, and 1280 pixels, and added a navigation browser regression. Expanded editor responsive coverage and tightened the Post header action gap; editor (6 tests), navigation (5 tests), and typecheck passed. No draft or moderation action was submitted.
- 2026-11-28: Compacted editor content-tag buttons at mobile widths and moved Gallery Browse to the footer as an always-visible active action. Post and Gallery headers passed 390/400px browser checks; Profile Preferences, Moderator Topics, and the Drafts dialog showed no horizontal overflow. The editor browser suite and typecheck passed.
- 2026-11-28: Reviewed the Nuxt layout shells and kept their centered root behavior; nested tabbed outlets now stretch unbounded page roots. Admin Settings passed layout checks at 390, 400, 768, and 1280 pixels; the focused browser test and typecheck passed.
- 2026-11-28: Consolidated tabbed route shells in PagedTabstrip; focused Admin and Feed browser tests passed.
- 2026-11-28: Set an approximate 400 CSS-pixel target, documented representative routes, and fixed/revalidated feed tabs and sorting at 390, 400, 768, and 1280 pixels. Broader route checks remain.
- 2026-11-27: Checked Search, Home, the Post editor, Preferences, Admin Settings, and Moderator Topics on signed-in production `v2026.6.6` at 390 and 320 CSS pixels. Recorded clipped tabs and sort controls. Restored the desktop viewport; no physical phone was used.
- 2026-11-19: Ticket created.
