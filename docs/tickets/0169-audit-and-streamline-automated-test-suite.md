# Ticket 0169: Audit and Streamline Automated Test Suite

## Status
- State: Planned
- Priority: Medium
- Next: Inventory test phases and record the baseline suite size and runtime.

## Goal
Review the complete automated test suite and retain a lean set of tests that detects meaningful regressions while reducing avoidable runtime and maintenance burden. Make UI tests resilient to incidental layout or copy changes without weakening checks for user-visible and accessibility contracts.

## Requirements
- [ ] Inventory tests across sequential and parallel server, browser, and integration phases; document duplicate, obsolete, flaky, and uniquely valuable coverage.
- [ ] Retained tests cover critical workflows, API contracts, meaningful failure paths, and regressions without duplicating equivalent checks.
- [ ] UI tests target accessible roles, states, interactions, and stable semantic or domain selectors; assert exact copy only when the copy itself is a user-facing or accessibility contract.
- [ ] Record full-suite runtime and test counts before and after the review, and verify the standard full suite passes with retained coverage.

## Tasks
- [ ] Measure and map the existing suite, setup costs, and repeated fixtures.
- [ ] Identify redundant, brittle, obsolete, or low-value tests and document the reason for each proposed removal or rewrite.
- [ ] Refactor assertions and organize tests around durable behavior and explicit contracts.
- [ ] Remove only tests whose unique regression value is preserved elsewhere or whose behavior is no longer supported.
- [ ] Run focused checks and the standard full suite; record final coverage decisions and runtime.

## Notes
- Prefer outcome and contract assertions over incidental DOM structure, exact presentation, or mutable prose; keep direct copy assertions when wording or accessible names are themselves the behavior under test.
- Avoid weakening useful checks or removing unique failure-path coverage solely to lower the test count.
- No fixed runtime target was provided; compare measured before/after runtime and justify any suite changes against retained regression value.

## Relevant Files
- tests/
- scripts/test-runner/
- playwright.config.ts
- package.json
- docs/Contributing.md

## Progress Log
- 2026-12-03: Ticket created.
