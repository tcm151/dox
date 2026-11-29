# Ticket 0149: Add Stable Selectors for Browser Tests

## Status
- State: Planned
- Priority: Medium
- Next: Inventory browser-test selectors that depend on visible labels, DOM position, or presentation-only classes.

## Goal
Establish consistent semantic markup and stable, language-independent selector hooks across app pages and components. Clear page and component structure should make the UI more predictable to navigate and browser tests more reliable through localization and copy or styling changes.

## Requirements
- [ ] App layouts, pages, and shared components use meaningful, consistent HTML landmarks and content elements to distinguish page regions and component boundaries; generic containers are not assigned misleading semantics.
- [ ] A consistent `data-testid` convention is established for elements that need stable browser-test hooks.
- [ ] Affected browser tests use stable hooks for structural targeting instead of relying on DOM position or presentation-only classes; tests of visible copy and accessible names continue to assert those behaviors directly.
- [ ] Semantic markup and stable hooks preserve intended interactions and styling, and affected browser suites pass without accessibility regressions.

## Tasks
- [ ] Audit app layouts, page templates, shared components, and browser tests for inconsistent semantic structure and brittle selectors.
- [ ] Define and document conventions for semantic page regions, component boundaries, and `data-testid` naming, including when to prefer semantic locators.
- [ ] Normalize semantic HTML across app layouts, pages, and shared components where element meanings fit; keep generic wrappers when no semantic element is appropriate.
- [ ] Add stable hooks to relevant markup and migrate affected browser tests.
- [ ] Run affected browser suites and retain direct assertions for visible labels, accessible names, and interactions.

## Notes
- Ticket 0062 established the browser test harness; this ticket addresses selector stability, not test-runner or fixture infrastructure.
- Semantic elements should reflect actual content structure; do not mechanically replace generic wrappers. Stable hooks identify elements independently of labels but do not replace accessibility or user-visible behavior assertions.

## Relevant Files
- tests/parallel/search.browser.test.ts
- tests/parallel/
- tests/sequential/
- app/layouts/
- app/pages/
- app/components/
- docs/Contributing.md

## Progress Log
- 2026-11-28: Expanded the ticket to include consistent semantic HTML structure across app pages and components.
- 2026-11-28: Ticket created.
