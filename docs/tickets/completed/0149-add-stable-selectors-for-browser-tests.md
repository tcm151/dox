# Ticket 0149: Add Stable Selectors for Browser Tests

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Establish consistent semantic markup and stable, language-independent selector hooks across app pages and components. Clear page and component structure should make the UI more predictable to navigate and browser tests more reliable through localization and copy or styling changes.

## Requirements
- [x] App layouts, pages, and shared components use meaningful, consistent HTML landmarks and content elements to distinguish page regions and component boundaries; generic containers are not assigned misleading semantics.
- [x] A consistent convention is established: prefer semantic locators and existing domain or control classes, use stable icon relationships where appropriate, and add concise purpose-specific classes only when existing markup has no reliable target; put identifier classes first in the class list.
- [x] Affected browser tests use semantic structure and targeted classes instead of relying on DOM position, presentation-only classes, or mutable copy; tests of visible copy and accessible names continue to assert those behaviors directly.
- [x] Semantic markup and stable hooks preserve intended interactions and styling, and affected browser suites pass without accessibility regressions.

## Tasks
- [x] Audit app layouts, page templates, shared components, and browser tests for inconsistent semantic structure and brittle selectors.
- [x] Define and document conventions for semantic page regions, component boundaries, and stable browser selectors, including when to reuse existing markup or add a targeted class.
- [x] Normalize semantic HTML across app layouts, pages, and shared components where element meanings fit; keep generic wrappers when no semantic element is appropriate.
- [x] Reuse existing semantic structure and classes where reliable; add targeted classes only when needed, put identifier classes first, and migrate affected browser tests.
- [x] Run affected browser suites and retain direct assertions for visible labels, accessible names, and interactions.

## Notes
- Ticket 0062 established the browser test harness; this ticket addresses selector stability, not test-runner or fixture infrastructure.
- Semantic elements should reflect actual content structure; do not mechanically replace generic wrappers. Stable hooks identify elements independently of labels but do not replace accessibility or user-visible behavior assertions.
- Prefer existing semantic and domain/control selectors, including stable icon-based `:has()` selectors, before adding classes solely for browser targeting. Put any necessary identifier class first in the class list.
- Use `<main>` for dominant page content, `<article>` for self-contained content, `<section>` for thematic groups with headings, and `<nav>` for navigation links. Use `<aside>` for auxiliary content or structure positioned alongside and indirectly related to the main content, such as a thread indent line. Use `<header>` and `<footer>` to group any appropriate elements and communicate their introductory or footer context within a page or section. Represent repeated items with `<ul>` or `<ol>` and `<li>`. Lists outside `.content` use the shared global reset for native markers, margins, and padding; retain rendered-content styles inside `.content`. Follow the [MDN HTML elements reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements).

## Relevant Files
- tests/parallel/search.browser.test.ts
- tests/parallel/
- tests/sequential/
- app/layouts/
- app/pages/
- app/components/
- docs/Contributing.md

## Progress Log
- 2026-12-03: Completed the semantic-markup and selector audit, replaced layout-only landmark misuse, and migrated affected browser tests to accessible roles, semantic lists, and stable component classes. `yarn.cmd typecheck`, `yarn.cmd test` (360/360), and `yarn.cmd build` passed.
- 2026-11-30: Migrated the account-email test's stale `main.form` locator to the semantic Login dialog and named fields. The focused test passed, and the full `yarn.cmd test` suite passed (322/322).
- 2026-11-30: Finished the current navbar accessibility pass by giving Home an explicit name and hiding decorative navbar icons; the Store, Feedback, and Logout controls retain explicit names. Added role-based regression coverage. `yarn.cmd typecheck` and `yarn.cmd test --file navigation.browser.test.ts` (17/17 including setup) passed; the broader semantic and selector audit remains in progress.
- 2026-11-30: Removed the Topics field’s misleading nested `<main>` and replaced modal-content `<main>` wrappers with generic containers; retained the configured app root tag. Added a browser assertion for the editor subtree and gave icon-only navbar controls explicit accessible names without adding selector classes. `yarn.cmd typecheck`, `yarn.cmd test --file navigation.browser.test.ts` (17/17 including setup), and `yarn.cmd test --file editor.browser.test.ts` (17/17 including setup) passed. The wider semantic and selector audit remains in progress.
- 2026-11-30: Continued the semantic audit by converting Store offers, Poll responses, ContentTagSelector options, and Developer query history to semantic lists. Migrated editor and preference tests to accessible-name selectors and made thread-feed tests click the seeded content rather than an ambiguous card center. `yarn.cmd typecheck` passed and `yarn.cmd test` passed (321/321); remaining page and selector audits continue.
- 2026-11-30: Converted additional repeated content collections to semantic lists, including admin/moderator records, notification and hint items, pinned feed content, topic details, error entries, and contact addresses. Updated the registration browser selector to follow its list structure. `yarn.cmd typecheck` passed and `yarn.cmd test` passed (316/316). The broader semantic-markup and selector audit remains in progress.
- 2026-11-30: Verified typecheck, focused editing/search/feed specs, and the full browser suite (97/97 passed).
- 2026-11-30: Clarified that existing semantic, domain, and icon-based selectors should be preferred before adding targeted classes.
- 2026-11-30: Reworked browser targeting around semantic elements and purpose-specific classes; validation is pending.
- 2026-11-30: Added role-based HTML guidance and converted feed, comment, thread, and report collections to semantic lists.
- 2026-11-28: Expanded the ticket to include consistent semantic HTML structure across app pages and components.
- 2026-11-28: Ticket created.
