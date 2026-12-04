# Ticket 0169: Audit and Streamline Automated Test Suite

## Status
- State: In Progress
- Priority: High
- Next: Profile the Feed and Editor browser flows for safe reductions in request, navigation, or wait cost.

## Goal
Review the complete automated test suite and retain a lean set of tests that detects meaningful regressions while reducing avoidable runtime and maintenance burden. Make UI tests resilient to incidental layout or copy changes without weakening checks for user-visible and accessibility contracts.

## Requirements
- [ ] Inventory tests across sequential and parallel server, browser, and integration phases; document duplicate, obsolete, flaky, and uniquely valuable coverage.
- [ ] Retained tests cover critical workflows, API contracts, meaningful failure paths, and regressions without duplicating equivalent checks.
- [ ] UI tests target accessible roles, states, interactions, and stable semantic or domain selectors; assert exact copy only when the copy itself is a user-facing or accessibility contract.
- [ ] Record full-suite runtime and test counts before and after the review, and verify the standard full suite passes with retained coverage.
- [ ] An opt-in `--timings` mode reports one-line status and duration for each test file and test case across the available phases.

## Tasks
- [ ] Measure and map the existing suite, setup costs, and repeated fixtures.
- [ ] Add and document opt-in per-file and per-test timing output for server and browser reports.
- [ ] Identify redundant, brittle, obsolete, or low-value tests and document the reason for each proposed removal or rewrite.
- [ ] Refactor assertions and organize tests around durable behavior and explicit contracts.
- [ ] Remove only tests whose unique regression value is preserved elsewhere or whose behavior is no longer supported.
- [ ] Run focused checks and the standard full suite; record final coverage decisions and runtime.

## Notes
- Prefer outcome and contract assertions over incidental DOM structure, exact presentation, or mutable prose; keep direct copy assertions when wording or accessible names are themselves the behavior under test.
- Avoid weakening useful checks or removing unique failure-path coverage solely to lower the test count.
- Prioritize a small number of measurable, low-risk runtime improvements over a broad test-suite redesign.
- No fixed runtime target was provided; compare measured before/after runtime and justify any suite changes against retained regression value.

## Relevant Files
- tests/
- scripts/test-runner/
- playwright.config.ts
- package.json
- docs/Contributing.md

## Progress Log
- 2026-12-03: Audited test cleanup against same-run isolation. The account-email flow now skips its successful cleanup request while retaining failure cleanup; feed and comment-tree cleanup remain because shared feed state and deletion transitions depend on them. Updated contributor, testing, and programming guidance. The focused account-email test passed in 3.85s versus a 3.61s baseline (no measurable runtime gain); the comment-tree case passed in 4.29s with no safe redundant work found. Typecheck passed. The browser slice first had one intermittent search URL assertion failure (99/100; the focused search file passed) and then passed 128/128 in 99.5s.
- 2026-12-03: Reduced the public-feed browser flow by reusing one page and using its API contract for visibility transitions and cleanup; its focused timing changed from 3.52s to 2.55s. Consolidated appearance changes into one fewer save, though isolated timing stayed about 1.9s. The full browser slice passed 128/128 in 100.7s versus the earlier 102.6s baseline; an initial run had a load-sensitive navigation popup failure, but its file passed alone and the next full run passed.
- 2026-12-03: Timed the server slice (249/249; 58.2s) and browser slice (128/128; 102.6s). Replaced a fixed 200ms delay in the developer error-hint browser test with Playwright's clock; the focused test changed from 1.09s to 862ms while still checking persistence beyond the configured hint duration.
- 2026-12-03: Began a focused optimization pass; removing fixed waits improved the `feed.browser.test.ts` slice from 25.6s to 22.1s, and added opt-in per-file and per-test timing output to guide further work.
- 2026-12-03: Ticket created.
