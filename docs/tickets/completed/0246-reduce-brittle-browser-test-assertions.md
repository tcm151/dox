# Ticket 0246: Reduce Brittle Browser Test Assertions

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Keep browser tests from failing on harmless wording or styling changes. Keep the checks that catch broken behavior.

## Requirements
- [x] Functional browser tests do not depend on exact padding, margins, or other incidental layout values unless those values are an intentional, user-relevant layout contract.
- [x] Tests check meaningful user-visible outcomes rather than exact full strings of mutable copy, except where exact wording is itself a requirement.
- [x] Coverage for interactions, navigation, application state, validation outcomes, accessibility, and intentional responsive behavior remains intact.
- [x] Harmless copy or spacing adjustments do not cause unrelated behavior tests to fail.

## Tasks
- [x] Audit browser specs for assertions tied to exact copy, spacing, dimensions, or presentation details; distinguish incidental checks from intentional contracts.
- [x] Refactor incidental assertions to verify the relevant behavior or meaningful UI outcome while retaining checks for intentional layout and copy requirements.
- [x] Update browser-test guidance with the assertion conventions established by the audit.
- [x] Run affected browser specs and the browser suite; confirm any remaining exact-copy or layout assertions are intentional.

## Notes
- Ticket 0169 audited the test suite. This follow-up looks at browser assertions that still depend on wording or styling.
- Ticket 0149 covered stable selectors and markup. This ticket is about what the tests check, not how they find elements.
- Avoid weakening checks for accessibility, validation, or responsive behavior when those are part of the user-facing contract.
- Ticket 0175 explicitly requires the fullscreen editor's toolbar alignment, animation, and focus styling; keep those tests.
- Keep checks for feed position, access to the footer, the responsive topic sidebar, fixture content, displayed amounts and limits, and messages that distinguish states or explain how to recover. Check the value or state without requiring the whole sentence.

## Relevant Files
- tests/parallel/
- tests/sequential/
- docs/Contributing.md
- .github/skills/testing/SKILL.md
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/profile-preferences.browser.test.ts
- tests/sequential/22-feed-navigation.browser.test.ts

## Progress Log
- 2026-12-17: The user reported the full suite, including both browser phases, and typecheck passing. The audit retained checks for intentional layout and user-visible outcomes.
- 2026-12-17: Made the empty Posts test check that the feed is empty, not hidden by visibility preferences. The browser test has not run.
- 2026-12-17: Replaced incidental wording, icon, and class checks in feed, editor, moderation, account, and Store tests. Kept checks for distinct states, saved results, and required layout. The browser suite and typecheck have not run.
- 2026-12-17: The Home-to-Posts test now finds the sample post by its link and checks visible controls, the default sort, and a sort change. Kept the separate sort and scroll restoration tests.
- 2026-12-17: Removed an inline flex-class assertion and checked fullscreen label visibility rather than DOM presence. Retained the documented layout, focus, selection, Escape, and scroll contracts and checked that text survives restore. Browser verification is pending.
- 2026-12-17: Changed the Preferences and Filters retry coverage to assert that the alert appears and clears and the controls recover, rather than matching the exact error sentence. Documented the convention. Browser verification is pending.
- 2026-12-15: Ticket created.
