---
name: testing
description: "Use when running, debugging, or expanding ClassicForum tests; explains test phases, fixtures, commands, and concurrency-safe integration patterns."
argument-hint: "Optional test file or failure"
---

# ClassicForum Testing

## What To Test

- Favor a few durable integration tests that show features working together. Assert the result users depend on, such as a persisted change, a permission boundary, or the absence of side effects after rejection.
- Extend an existing workflow test before adding a new one. Test shared rules once at their owning layer; use representative routes to verify the wiring rather than repeating every input case across endpoints or layers. Use focused unit tests for shared logic with meaningful edge cases.
- Do not add tests to reach a coverage percentage. Keep visual-only checks in visual QA rather than turning viewport or styling variations into permanent browser cases.

## Validation Scope

- For an intermediate implementation slice, run the smallest useful focused test, disposable probe, or typecheck. Do not run the full suite or production build just because a slice changes application behavior or adds a route.
- Prioritize `yarn test` as the most important final validation evidence. The full suite requires a successful build, so do not also run `yarn build` solely as duplicate validation. Run a separate production build only when the production output itself needs checking or an independent release/CI gate requires it.

## Commands

- Run the full integration suite with `yarn test` (no arguments).
- Run no-server unit tests with `yarn test --unit`.
- Run the ordered sequential server and browser suites with `yarn test --sequential`.
- Run sequential and parallel server tests without browser tests with `yarn test --server`.
- Run browser and integration tests with required setup fixtures, without server test suites, with `yarn test --browser`.
- Run one parallel test with `yarn test --file <file>.<type>.test.ts`.
- Inspect a retained Playwright trace with `yarn test --inspect <path-to-trace.zip>`; add `--report <path>` to save the summary.
- Run `yarn typecheck` when changes affect TypeScript or Vue templates.
- Run `yarn build` when explicitly validating production output or when an independent release/CI gate requires it; route registration changes in an intermediate slice do not alone require a full build.

The focused `--file` command supports `tests/unit/*.unit.test.ts` and `tests/parallel/` server/browser/integration files. Unit files run without the test app or setup fixtures. A focused parallel run executes every sequential setup fixture before the selected file; other sequential server and browser tests are skipped. Sequential tests can only run in the full ordered suite with `--sequential` or `yarn test`. The runner caches the production test server under ignored `.nuxt/test-runner/`, keyed by app/server/shared/public source and build configuration; it still creates fresh temporary database and media directories for every run. Timing output summarizes total, startup/cache status, setup, test phases, and cleanup. Browser files are listed only when a file takes at least ten seconds.

## Test Runner

Use `docs/API.md` to locate route methods, access expectations, and detailed contracts. Confirm current behavior against the handler and tests; when a test exposes a route-contract change, reconcile the index as part of that change.

`scripts/test-runner/index.mjs` is the CLI entry point. `scripts/test-runner/server.mjs` creates a temporary `.test-output-*` directory for the run, including an embedded SurrealDB database and media directory, and starts an isolated Nuxt test app. The runner waits for `/api/health`, runs the test phases, then removes the temporary directory. Add `--keep-output` to retain the directory; the runner prints its path as `[test artifacts]`. Retained output includes temporary database, media, and session data. Run `yarn test --cleanup` as a standalone command to remove inactive root-level `.test-output-*` directories left by test or exploration runs, including their retained data and browser artifacts; active test runs are skipped.

The phases are:

1. `tests/unit/*.unit.test.ts` run without the test app or database. Full and `--server` runs include this phase; `--unit` runs it alone.
2. `tests/sequential/*.setup.test.ts` and `*.server.test.ts` run serially in one Vitest process, sorted by filename. Full runs and `--server` include both; `--browser` runs the setup files only. A focused parallel test runs all setup files before the selected file.
3. `tests/sequential/*.browser.test.ts` and `*.integration.test.ts`, run by Playwright in Chromium with one worker. `yarn test --sequential` runs the ordered sequential server and browser phases.
4. Before each parallel phase, `tests/parallel/00-settings.setup.test.ts` applies the shared content-capabilities profile. Then `tests/parallel/*.server.test.ts` run by Vitest with up to five file workers. `--server` includes the sequential and parallel server phases, as well as unit tests.
5. Before the parallel browser phase, the shared settings profile is applied again; `tests/parallel/*.browser.test.ts` and `*.integration.test.ts` then run by Playwright in Chromium with up to three workers and one test at a time per file. `--browser` runs the setup fixtures and both browser phases without the unit or Vitest server suites.

All phases share the same running app and isolated database. Sequential suites run before the parallel settings profile so they can verify production defaults. Files within the parallel server and browser phases may overlap; they share the enabled content profile and must not mutate global settings. Test files are colocated by phase; suffixes determine the runner. `.integration.test.ts` means one full-stack browser flow, not a file executed twice. Parallel files still share database state, so they must use unique records and clean up mutations.

Shared test helpers live in `tests/utils/`. `test-server.ts` provides `fetch`, `grabUser`, `grabExampleServer`, and `expectStatus`; `browser-fixtures.ts` provides `authenticatedPage`, which seeds the isolated admin session without navigating, plus separate `exampleServer` user sessions and `exampleData` record-ID arrays. Both readers use the data contracts and validators in `test-data.ts`. `vitest-fixtures.ts` provides per-test `temporaryAccounts` and `appSettings` fixtures. Browser tests navigate explicitly to the page under test; use an unauthenticated page when a test exercises the login UI. Example data and user sessions are stored under the temporary test directory and reused throughout the run. Failed runs still report aggregate phase timings and any slow browser files.

## Safe Test Data

- Browser specs receive a required `baseURL` fixture, an `apiUrl(path)` helper, and a `databaseQuery(accessToken, query)` helper from `browser-fixtures.ts`; use these instead of rebuilding URL and database-request setup in each spec.
- For API setup before browser navigation, use `authenticatedSession` for the token and `apiUrl` for requests; use `seedBrowserProfiles(page, sessions)` for saved-profile storage and `page.addInitScript` for other test-specific browser storage needed by the first target route instead of navigating just to read a token or establish an origin.
- `databaseQuery` returns Playwright's response so tests can assert or inspect the result; pass `{ timeout }` for a deliberately bounded query or cleanup request.
- Give each test-created record and searchable field a unique, test-specific value.
- Use `uniqueTestId()` from `tests/utils/test-data.ts` for unique identifiers and markers; timestamp-only suffixes can collide when parallel tests run in the same millisecond. Pass a length from 1 to 32 when a schema or field limit requires a shorter ID, and keep it as long as the limit allows to reduce collision risk.
- All phases in one run share the same isolated database. Clean up data when it can affect another test in that run, such as shared fixtures or records returned by broad lists, feeds, counts, or ordering. Do not delete test-owned database records solely for cross-run hygiene; the runner discards the temporary database and media directory after the run.
- Keep cleanup that is itself part of the behavior under test. When cleanup is needed for same-run isolation, use `finally` so a failing test does not leave shared state behind.
- For Vitest server tests, use awaited `expect.poll` with an explicit message and bounded timeout only when the result is genuinely eventual; await ordinary requests directly. Use `vi.waitFor` to obtain a value before snapshot assertions. Browser specs use Playwright, so keep its auto-retrying assertions and locators rather than importing Vitest APIs.
- Use Vitest `test.each` or `describe.each` for repeated contracts over explicit input values, especially boundary and rejected-input cases. Give each case a readable name, keep its data independent, and retain separate tests when setup or side effects differ.
- Register cleanup for test-owned resources such as spies or temporary files with Vitest `onTestFinished` when it keeps cleanup close to acquisition. Use the test-context hook for concurrent tests; retain `finally` for shared database mutations that need same-run isolation.
- `stubDatabaseQuery` registers `vi.unstubAllGlobals()` with `onTestFinished`; tests using it do not need a separate global-stub cleanup block. Restore spies explicitly when their effects could outlive the test.
- Use typed Vitest `test.extend` fixtures with `onCleanup` only for repeated setup and teardown; keep simple one-off setup in existing helpers.
- Server tests that create disposable accounts can use the `temporaryAccounts` fixture's `create` method; it tracks accounts and cleans them up after each test. Keep `finally` for database records and shared-state mutations whose cleanup ordering matters.
- Tests that change global app settings can use the `appSettings` fixture's `original`, `update`, and `restore` helpers; it restores settings after a test even if assertions or other cleanup fail.
- Use fake timers for timer behavior instead of wall-clock delays. Install them before the code under test schedules work, restore them in `finally` or a hook, and remember that Vitest polling APIs advance fake time while retrying.
- Assert against records created by the current test, using their IDs or a unique marker. Do not compare global before/after lists or assume the total number or order of shared records stays fixed while parallel files run.
- Avoid changing roles or other state on shared example users in parallel files. Prefer a dedicated test user; when shared state is unavoidable, put that test in `tests/sequential` and restore state in `finally`.
- Keep concurrency behavior inside one test: issue the competing requests from that test and assert their outcomes. Do not rely on two test files racing each other to exercise application concurrency.

For example, after a rejected publish request, check that no gallery with that test's unique description exists instead of comparing every gallery before and after the request.

## Diagnosing Failures

1. Start with the smallest relevant test or check. Run `yarn test` when validating a completed feature integration or when focused failures indicate a broader regression.
2. Rerun a failing parallel file with `yarn test --file <file>.<type>.test.ts` to check it alone. Use only the test filename; required setup fixtures run before it. Sequential tests cannot be run individually; use `yarn test --sequential` to preserve their order.
3. If the console output is insufficient, add `--keep-output` to retain the `.test-output-*` directory and read the printed `[test artifacts]` path. Inspect `phase-*-summary.json` for the test report. For browser failures, use the matching `browser-results/` directory: read `error-context.md`, inspect `test-failed-*.png`, and run `yarn test --inspect <path-to-trace.zip>` to summarize the failing assertion, recent browser actions, API requests, and console warnings/errors. Use `--report <path>` to save the summary, or open the full trace with `yarn playwright show-trace <path-to-trace.zip>`. Run `yarn test --cleanup` after debugging to remove leftover test and exploration output directories.
4. If a parallel test repeatedly passes alone but fails in the parallel phase, inspect shared records, fixture-user mutations, global list snapshots, ordering assumptions, and resource contention. Fix isolation issues at their narrowest boundary; if it remains unstable only under parallel load, consider moving it to the sequential phase and document the reason rather than weakening the assertion.
5. Fix isolation at the narrowest boundary, then rerun the focused file. Rerun the full suite when validating a completed feature integration or when broader regressions require it.

Browser specs validate workflows, state changes, and app integration in Chromium. They complement API assertions and do not replace checks of database atomicity, authorization, or migrations; they are not general visual-QA tests.

Browser specs should focus on user workflows, state changes, and integration between app features. Avoid layout, spacing, color, hover, and accessibility-only assertions; prefer selectors based on dedicated classes, semantic structure, field names, routes, or icon classes over visible labels. Assert exact copy only when the text itself is part of the behavior or contract.

## Browser Test Preflight

Before adding or repairing a browser spec, check each locator against the HTML on the route where it runs. Review the page, layout, and any component that renders the control. If browser execution is available, confirm against the rendered DOM or a trace snapshot under the same account and settings as the test. Otherwise, check the templates and report the result as source-only.

- Check that the control exists and is unique in its intended region. Include conditional rendering, permissions, and feature settings. For example, the navbar Home link points to `/feed`; `/feed/home` belongs to the feed tab strip, not a user profile.
- Verify the element's actual role, accessible name, and activation behavior. Decorative icons should not contribute to a name. For a card with nested controls, use its actual detail link rather than clicking the card center; use keyboard activation when the link is keyboard-only.
- After navigation, wait for the expected URL and a destination-specific control or settled state. Register request waits before the triggering action and identify the intended request by method, path, and relevant query or body. Assert the resulting UI or persisted state rather than relying on a fixed delay or a longer timeout.
- When fixing a failure, search nearby specs for the same selector, shared component, or waiting pattern. Fix confirmed sibling issues without weakening the assertions that catch regressions.
