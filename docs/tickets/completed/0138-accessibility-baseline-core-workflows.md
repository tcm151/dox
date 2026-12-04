# Ticket 0138: Accessibility Baseline for Core Workflows

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Establish and improve accessibility across sign-in, feed browsing, publishing, and settings through focused keyboard reviews and browser regressions. Document assistive-technology coverage and its limits; this ticket does not claim screen-reader verification or WCAG conformance.

## Requirements
- [x] A documented accessibility target and representative browser and assistive-technology test matrix cover the scoped workflows, with tested pairings distinguished from untested ones.
- [x] Keyboard-only review verifies logical navigation, visible focus, usable controls, and no keyboard traps in each scoped workflow.
- [x] The ticket documents that manual screen-reader review was not performed and makes no screen-reader conformance claim.
- [x] High-impact barriers found in scope are fixed or transferred to linked follow-up tickets with clear acceptance criteria.
- [x] Focused accessibility regression checks run in the existing browser test suite, and remaining known limitations are documented.

## Tasks
- [x] Select the conformance target, assistive technologies, browsers, and representative sign-in, feed, publishing, and settings journeys.
- [x] Audit the scoped journeys with keyboard-only navigation, recording reproducible findings.
- [x] Document the screen-reader testing limitation without implying manual verification.
- [x] Fix high-impact issues in the owning components and create linked follow-up tickets for intentionally deferred work.
- [x] Add focused browser regressions for corrected accessibility barriers and document the review results.

## Notes
- Reuse the existing isolated browser validation infrastructure from completed Ticket 0062; keep automated checks focused on actionable regressions rather than treating an automated scan as proof of full conformance.
- WCAG 2.2 AA is the review target; the representative browser and assistive-technology matrix is documented in Contributing.
- Manual screen-reader testing was not performed and is out of scope for this ticket. Browser accessibility snapshots and regressions are not substitutes for actual screen-reader testing; this ticket does not claim conformance.
- The current release adds HTML `name` attributes to some settings controls. These are not accessible names by themselves; include the moved `/profile/*` forms and admin settings in the label and keyboard review. Screen-reader verification was not performed.
- On `/feed/search`, Tab reached the advanced filters button, Space opened it, and the next Tab reached Type. The button exposes its expanded state but has no accessible name. Fixed: the button now has an accessible "Search filters" name with unchanged keyboard behavior.
- On `/editor/post`, Title and Content have visible labels but appear as unnamed textboxes. The Link and Title inputs on `/editor/link` also have no associated labels. Fixed: labels are associated through `for`/`id`, the shared Markdown editor associates its label with the textarea via `useId`, and its icon-only toolbar buttons expose their tool names as accessible labels.
- The Topics field added an extra nested `<main>` landmark. Its wrapper is now a generic `<div>`, and the editor regression asserts there is no main landmark inside the editor subtree; the configured app-root `<main>` remains unchanged.
- The signed-in navbar's Home link was named by its icon and abbreviated brand text, and several other links included decorative icon glyphs in their names. Fixed with an explicit Home name and hidden decorative icons; the focused browser regression checks global navigation names.
- On `/profile/preferences`, Tab reached global navigation, profile tabs, Save/Cancel, named settings controls, and footer links in order. The focused animation toggle showed visible focus; no preference values were changed.
- On `/profile/preferences`, the animation and notification checkboxes use `display: none` in the shared Toggle, so they cannot receive keyboard focus or appear in the accessibility tree. Fixed: the Toggle checkbox is now visually hidden but focusable with a focus-visible ring on the switch, and it takes an accessible name from a new `ariaLabel` prop (falling back to the visible `label` prop). The preferences toggles and Hint duration field now carry accessible names.
- Admin settings toggles previously had only HTML form `name` attributes, which are not accessible names. Each toggle now receives an accessible name matching its visible setting label; focused regression coverage checks the Admin Feeds controls.
- At 320 CSS pixels on `/feed/home`, the Search tab remained fully offscreen when focused. Ticket 0139 tracks the shared layout; include focus visibility in its regression check.
- On the signed-out local feed, the Login button opens Profiles when saved profiles exist. Before the fix, Tab from the Profiles overlay moved focus to the background Register link. The shared `Window` overlay now exposes a titled modal dialog, focuses within it, traps Tab/Shift+Tab, restores previous focus, and has an accessible close name; UserManager explicitly passes visibility and close state. Manual screen-reader review was not performed.
- The Home feed refresh icon was keyboard-reachable but had no accessible name. The feed and comment-section refresh buttons now expose the names "Refresh feed" and "Refresh comments".
- Ticket 0158 completed keyboard-accessible semantic detail links for the supported content previews while preserving pointer behavior. Manual screen-reader testing was not performed; browser regressions do not establish screen-reader conformance.

## Relevant Files
- app/components/system/Login.client.vue
- app/components/system/Navbar.client.vue
- app/components/form/fields/TopicField.vue
- app/pages/feed.vue
- app/pages/feed/home.vue
- app/pages/feed/search.vue
- app/pages/editor/
- app/pages/profile/
- app/pages/admin/settings.vue
- app/pages/moderator/topics.vue
- app/components/form/MarkdownEditor.vue
- app/components/form/Toggle.vue
- app/components/lists/Feed.vue
- app/pages/post/components/CommentSection.vue
- app/components/containers/Window.vue
- app/components/system/UserManager.client.vue
- app/app.vue
- app/utils/focusTrap.ts
- tests/utils/browser-fixtures.ts
- tests/parallel/feed.browser.test.ts
- tests/parallel/editing.browser.test.ts
- tests/parallel/navigation.browser.test.ts
- playwright.config.ts
- docs/Contributing.md

## Progress Log
- 2026-12-04: Ticket 0158 completed with keyboard-focusable semantic detail links and browser regression coverage across all six supported preview destinations. No manual screen-reader review was performed.
- 2026-12-03: Closed the baseline after the user confirmed that actual screen-reader testing will not be performed. Updated scope and limitations to distinguish keyboard/browser evidence from screen-reader verification; no screen-reader conformance or WCAG conformance is claimed.
- 2026-12-03: Completed read-only keyboard walkthroughs of the signed-in feed, post editor, and preferences; recorded visible focus, control order, and accessible names above. Ticket 0158 tracks keyboard-inaccessible feed preview destinations. The screen-reader matrix remains intentionally untested per user direction. `yarn.cmd typecheck`, `yarn.cmd test` (360/360), and `yarn.cmd build` passed.
- 2026-11-30: Updated the account-email browser test to target the Login dialog and its named Username/Password fields instead of the removed `main.form` wrapper. The focused test passed, and `yarn.cmd test` passed (322/322). The shared-browser feed keyboard walkthrough could not continue because `http://localhost:3000` refused the connection; the remaining feed review and assistive-technology matrix stay open.
- 2026-11-30: A read-only keyboard walkthrough of signed-in `/profile/preferences` reached the global navbar, profile tabs, Save/Cancel, all named settings controls, and footer links in order; the focused animation toggle showed visible focus and no values were changed. The snapshot exposed the Home link and other nav labels with icon glyphs, so the brand now has an explicit Home name and navbar icons are decorative; Feedback, Logout, and Store remain explicitly named. `yarn.cmd typecheck` and `yarn.cmd test --file navigation.browser.test.ts` (17/17 including setup) passed. No screen-reader or desktop accessibility feature was used; the assistive-technology matrix remains open.
- 2026-11-30: A read-only keyboard walkthrough of signed-in `/editor/post` reached navigation, editor tabs, fields, toolbar, topics, and footer actions without submitting; the Upload control showed visible focus. The snapshot exposed Feedback and Logout by icon glyph only, so the shared navbar controls now have explicit names and decorative icons (the conditional Store link is named too). Removed misleading `<main>` wrappers from Topics and modal content. `yarn.cmd typecheck`, `yarn.cmd test --file navigation.browser.test.ts` (17/17 including setup), and `yarn.cmd test --file editor.browser.test.ts` (17/17 including setup) passed. Settings and remaining feed keyboard review, plus the screen-reader matrix, remain open.
- 2026-11-30: Strengthened editor and preference browser coverage to target controls by accessible names; preference toggles are exercised with Space and restored through Cancel. `yarn.cmd typecheck` passed and `yarn.cmd test` passed (321/321). Manual keyboard review of the remaining feed-content, publishing, and settings journeys and the screen-reader matrix remain open.
- 2026-11-30: A read-only review on local development `2026.6.7` found unnamed Admin Feeds checkboxes. Added accessible names to all Admin Settings toggles; the browser snapshot now exposes search, topics, and home as named checkboxes. `yarn.cmd typecheck` passed and `yarn.cmd test --file settings.browser.test.ts` passed (18/18 including setup). Further publishing/settings keyboard review and the screen-reader review remain open.
- 2026-11-30: With permission, performed a read-only keyboard walkthrough on signed-in local development `2026.6.7`. Focus reached feed navigation and sort controls, then skipped the first content preview and reached nested slideshow arrows; visible focus was observed on the brand. Created follow-up Ticket 0158 for preview-card keyboard access. Publishing/settings keyboard checks and the screen-reader review remain open.
- 2026-11-30: The complete `yarn.cmd test` suite passed (316/316), including existing accessibility browser regressions. No shared-browser or screen-reader review was performed in this pass; the manual keyboard and screen-reader checklist remains open.
- 2026-11-30: Continued the read-only keyboard review on signed-out Home: focus reached the brand, Login/Register, feed tabs, an icon-only refresh button, and the New/Hot/Top sort buttons. Added accessible names to feed and comment refresh buttons; tests retain structural `.refresh` selectors and assert the names separately. `yarn.cmd typecheck` passed; `yarn.cmd test --file feed.browser.test.ts` passed (15/15 including setup). `yarn.cmd test --file editing.browser.test.ts` finished with 4 failures in unrelated post/thread editing and archive flows, including API cleanup timeouts; the comment-tree test containing the refresh-name assertion was not among the reported failures. The broader keyboard and screen-reader reviews remain open.
- 2026-11-30: Read-only keyboard review on the local signed-out feed showed a visible focus ring on the first Tab stop and Login as the next stop. Login opened Profiles because a saved profile existed; the following Tab escaped to the background Register link. Added a shared focus-trap helper and applied it to Popup and Window; the Profiles window now has dialog semantics, initial and restored focus, and a labelled close button. The focused navigation regression and `yarn.cmd typecheck` passed; `yarn.cmd test --file navigation.browser.test.ts` passed (16/16 including setup). This covers keyboard behavior, not a screen-reader review; the remaining workflow matrix is open.
- 2026-11-29: The Login dialog now remains modal through the shared overlay exit transition and closes afterward, preserving the smooth close and focus return. Focused navigation, settings, and topic browser suites passed (16/16, 17/17, and 15/15 including setup), and `yarn.cmd typecheck` passed. Manual keyboard-only and screen-reader reviews remain outstanding.
- 2026-11-29: Added keyboard focus-boundary handling to the shared native Popup after Chromium moved focus to the document body when Tab was pressed from the last control. Login now has a named dialog, associated Username/Password labels, a keyboard-operable trigger and password-reset control; the compact feed tab names are also covered. `yarn.cmd typecheck` and `yarn.cmd test --file navigation.browser.test.ts` passed (16/16 including setup). Screen-reader review and the wider manual keyboard audit remain outstanding.
- 2026-11-29: Documented WCAG 2.2 AA and a representative browser/assistive-technology matrix in Contributing. Replaced Admin Settings' clickable headings with named, keyboard-operable buttons and the moderator topic actions with named links. Focused browser regressions were added; rendered and screen-reader checks remain pending.
- 2026-11-28: The full test suite passed (271/271), including the focused browser accessibility regressions. Screen-reader and broader keyboard reviews, the conformance target, and the remaining mouse-only controls are still open.
- 2026-11-27: Fixed the recorded naming and focus barriers in source: named the advanced search filters toggle, associated the post/link editor labels and the shared Markdown textarea with their inputs, gave Markdown toolbar buttons accessible labels, made the shared Toggle checkbox focusable with a visible focus ring and accessible name, and named the preferences toggles and Hint duration field. Added focused browser regressions in the search, settings, and editor parallel suites. Source-verified only; no test run, screen reader, or rendered check was possible in this workspace. The `/admin/settings` and `/moderator/topics` mouse-only controls remain open.
- 2026-11-27: Reviewed editor, preferences, admin settings, and moderator topic controls on signed-in production `v2026.6.6`. Confirmed missing labels, hidden checkboxes, and mouse-only controls in the rendered page or accessibility snapshot. This was not a screen-reader review.
- 2026-11-27: Checked keyboard navigation into the advanced search filters and confirmed the unnamed toggle in the accessibility snapshot. Did not run a screen reader or complete the keyboard review.
- 2026-11-19: Ticket created.
