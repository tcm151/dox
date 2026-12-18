# Contributing

Follow these steps to build and run the site on your local machine.

For suspected vulnerabilities, use the private reporting process in [SECURITY.md](../SECURITY.md); do not report them in public issues.

## 1. Setup Repository

Clone the repo from GitHub. Use Node.js 24 LTS or newer and `yarn`.

I recommend using [nvm-windows](https://github.com/coreybutler/nvm-windows) to manage your Node.js installations. You can install yarn globally with:

```bash
npm install --global yarn
```

## 2. Choose Your Database Mode

ClassicForum supports two SurrealDB modes:

- **remote**: connect to an external SurrealDB server over RPC.
- **embedded**: run SurrealDB from inside the app process via a local engine.

Choose one mode and set `NUXT_SURREAL_INFO_TYPE` accordingly.
For SurrealDB documentation and ClassicForum-specific database configuration, see the [SurrealDB guide](SurrealDB.md).

## 3. Environment Variables

Create a `.env` file with these parameters:

```bash
PORT= # the port of your running Nuxt instance. Ex: 3000
NUXT_PUBLIC_BASE_URL= # the public address of your running Nuxt instance. Ex: http://localhost:3000
# Developer > Info captures build time and Git revision/ref automatically; no extra metadata variables are required.

NUXT_PUBLIC_SITE_TITLE= # the title you'd like to be displayed in the browser tab
NUXT_PUBLIC_SITE_TITLE_SHORT= # the shortened title used when space is limited

NUXT_SURREAL_INFO_TYPE= # the SurrealDB instance type. Ex: remote or embedded
# remote example: http://localhost:8000/rpc
# embedded example: rocksdb://./database/default.db
NUXT_SURREAL_INFO_URL=
NUXT_SURREAL_INFO_NAMESPACE= # the namespace you'd like to use. Ex: example
NUXT_SURREAL_INFO_DATABASE= # the database you'd like to use. Ex: development
NUXT_SURREAL_INFO_USERNAME= # your SurrealDB root username, when remote
NUXT_SURREAL_INFO_PASSWORD= # your SurrealDB root password, when remote

NUXT_SURREAL_ADMIN_EMAIL= # required on an empty database; email for the default account
NUXT_SURREAL_ADMIN_NAME= # required on an empty database; name for the default account
NUXT_SURREAL_ADMIN_PASSWORD= # required on an empty database; password for the default account

NUXT_DATA_PATH= # the path where media and embedded databases are saved

# OPTIONAL, only supply if needing to send emails
# You can use your personal gmail account as an SMTP server
# https://support.google.com/a/answer/176600?
NUXT_SMTP_HOST=
NUXT_SMTP_PORT=
NUXT_SMTP_USER=
NUXT_SMTP_PASS=
NUXT_SMTP_TITLE=
```

Use these canonical `NUXT_*` names in `.env`. Nuxt reads them at runtime; restart the app after changing a value. No rebuild is needed.

## 4. Start SurrealDB (Remote Mode Only)

If `NUXT_SURREAL_INFO_TYPE=remote`, start SurrealDB separately:

```bash
surreal start --user <username> --pass <password> <protocol>://<path_to_database_file>
```

If `NUXT_SURREAL_INFO_TYPE=embedded`, skip this step.

## 5. Run the App

Start the app:

```bash
yarn dev
```

If setup is correct, logs will show a successful connection message including namespace, database, and URL. Confirm startup completed by requesting `/api/health`; a healthy response has `app` and `database` set to `ready` and includes the running version.

```
Connecting to remote/embedded instance...
Connected to <namespace>:<database> @ <url>.
```

### Automated Integration Tests

Install dependencies and run the test suite:

```bash
yarn install
yarn test
```

#### Test Runner And Isolation

The integration runner builds a Nuxt/Nitro server with an embedded SurrealDB database and media directory under a unique `.test-output-*` folder. It does not use the configured development or production database.

- It waits for `/api/health` to report the app and database as ready, then stops the server and removes the temporary folder. The `--unit` phase skips app and database startup.
- `--keep-output` retains the folder, including Playwright traces and screenshots, and prints its path as `[test artifacts]`. It contains temporary database, media, and session data.
- `yarn test --cleanup` removes inactive root-level `.test-output-*` folders left by tests or exploration. Active runs are skipped; retained database, media, session, and browser data are deleted.

The compiled test server is cached under the ignored `.nuxt/test-runner/` directory using a fingerprint of application, server, shared, public, and build configuration inputs. Source or dependency changes invalidate the cache; each run still gets a fresh database and media directory.

#### Test File Organization

- Add no-server tests under `tests/unit/` with the `*.unit.test.ts` suffix.
- Add sequential setup tests under `tests/sequential/` with the `*.setup.test.ts` suffix. Put tests that change shared settings, roles, or seeded records in `tests/sequential/`; keep independent tests under `tests/parallel/`.
- Name server-only Vitest tests `*.server.test.ts`, browser-only Playwright tests `*.browser.test.ts`, and full-stack UI-to-server Playwright flows `*.integration.test.ts`.
- Organize browser specs by page tab or subtab when the flows are independent. Keep cross-tab journeys and shared page behavior together; sections within one page, such as Admin Settings, do not need separate files.
- Sequential test filenames use numeric prefixes at the start and are sorted by full filename. When adding or splitting files, choose names that preserve the required execution order.
- Run each integration test once in a real browser against the isolated server; it is not duplicated across runners.
- Keep shared helpers in `tests/utils/`. `test-server.ts` provides API access and named sessions. `browser-fixtures.ts` provides `authenticatedPage`, which seeds the isolated admin session without navigating, and the separate `exampleServer` and `exampleData` fixtures.
- The server and browser phases share one isolated app, database, and media directory. Ordered sequential setup and server files run in one serial Vitest process, sorted by filename. Parallel server and browser phases can run up to five files concurrently.
- Parallel tests must use unique test data and assert against their own markers. Clean up only when data can affect another test in the same run (for example, shared fixtures or records returned by broad lists, feeds, counts, or ordering) or when deletion is part of the behavior under test. The temporary database and media directory are discarded after the run.

#### Run Test Phases And Files

Run the full suite with `yarn test` and no arguments. Test phases and single-file runs are selected as follows:

- `--unit` runs the no-server unit phase.
- `--server` runs unit and sequential/parallel server tests without Playwright.
- `--browser` runs setup fixtures and both sequential and parallel browser suites without Vitest server suites.
- `--sequential` runs the ordered sequential server and browser suites.
- `--file <filename>` runs one test file. A `*.unit.test.ts` file runs without the app or setup; a parallel server, browser, or integration file starts the isolated app and runs every sequential setup fixture first. Sequential tests can only be run with `--sequential` or the full suite, preserving their order.

Examples:

```bash
yarn test --cleanup
yarn test --unit
yarn test --server
yarn test --browser
yarn test --sequential
yarn test --file posts.server.test.ts
yarn test --file posts.server.test.ts --timings
yarn test --file posts.server.test.ts --keep-output
yarn test --file registration.integration.test.ts
yarn test --inspect .test-output-<run>/browser-results/<test>/trace.zip
yarn test --inspect .test-output-<run>/browser-results/<test>/trace.zip --report trace-report.md
```

#### Timings And Failure Diagnosis

- Each run reports total, app startup (with cache status), setup, server tests, browser phase, and cleanup. Unit-only runs skip app startup and report their test and cleanup timings.
- Add `--timings` to print one line per file and test with its result and duration, slowest first. Test names include their enclosing `describe` path, joined with ` > `. This works with the full suite and the `--file`, `--browser`, `--server`, and `--sequential` slices.
- For more detail, rerun a parallel test file with `--file <filename> --keep-output`. Read the phase and failing test from the console output, then inspect `phase-*-summary.json` in the printed `.test-output-*` folder.
- For browser failures, inspect the matching folder under `browser-results/`: `error-context.md` has the failure and page snapshot, `test-failed-*.png` shows the page, and `trace.zip` contains the interaction and network timeline. Use `yarn test --inspect <path-to-trace.zip>` to print the failure, recent browser actions, API requests, and console warnings/errors without request headers. Add `--report <path>` to save the same summary. You can also open a trace with `yarn playwright show-trace <path-to-trace.zip>`.
- Retained folders are not removed automatically; delete them when debugging is complete.

#### Browser Test Conventions

Install Chromium locally with `yarn playwright install chromium`; CI installs it through the workflow. Parallel browser files use up to three workers, while sequential files use one. `authenticatedPage` seeds the admin session without navigating; navigate explicitly to the page under test and use an unauthenticated `page` for login tests. `exampleServer` stores named sessions, and `exampleData` stores representative record IDs. Assert visible markup, navigation, and interactions rather than implementation details.

Use the `baseURL` fixture and `apiUrl(path)` for API setup; don't add per-test guards or rebuild absolute URLs. Use `databaseQuery(accessToken, query)` for database setup and cleanup, and check its response as needed. Call `seedBrowserProfiles(page, sessions)` before navigation instead of repeating the saved-profile storage shape.

Prefer semantic locators and existing domain or control classes. For icon buttons, a stable relation such as `.reply-composer button.success:has(.fa-solid)` may avoid adding a class. Add a concise, purpose-specific class only when needed, and put it first in the class list. Avoid presentation classes, DOM position, or mutable copy as primary selectors; assert visible copy and accessible names separately.

Before adding or repairing a browser test, compare its locators and waits with the HTML on the actual route, then check nearby specs that use the same controls. Follow the [browser test preflight](../.github/skills/testing/SKILL.md#browser-test-preflight) for route, accessibility, and timing checks.

For a retry flow, check that the alert appears, the retry succeeds, and the alert clears when the controls are usable again. Check exact wording or CSS values only when they are part of the behavior under test.

Choose elements by their content role: `<main>` for the primary page content, `<article>` for self-contained content, `<section>` for a headed theme, `<nav>` for navigation, and `<aside>` for related auxiliary content. Use `<header>` and `<footer>` for introductory and closing content, lists for repeated items, and `<div>` only when no semantic element fits. Lists outside `.content` use the global reset and layout utilities; lists inside `.content` keep rendered-content styles. See the [MDN HTML elements reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements).

### Tracking Source Comments

Run `yarn standup` to review tickets and the current source comment inventory, or `yarn standup --focus todos` for just the inventory. Every matching comment is listed with its path and line number, including tentative cleanup ideas and markers without tickets; the report does not truncate this list.

The scan covers tracked and non-ignored untracked source/configuration files throughout the repository, not just `app/`. It excludes prose, lockfiles, binaries, and generated/ignored files. It recognizes case-insensitive `TODO`, `FIXME`, `XXX`, `HACK`, `BUG`, `WORKAROUND`, and `TECHDEBT` immediately after a comment delimiter, including block-comment continuation lines; `@todo` is also supported. This is a line-based scan, not a language parser.

Keep unfinished-work markers in that form so standup can inventory them consistently. When a ticket exists, include its four-digit ID as `TODO(0183)`, `TODO #0183`, or `TODO Ticket 0183`; the inventory shows the ticket's current state and identifies unknown or duplicate IDs. Review unlinked comments during standup, create tickets when the scope is actionable, and remove stale markers when their behavior has been verified as complete.

For server HTTP errors, use `createError({ status, statusText, message })`. Set `message` explicitly when preserving an existing native error message: H3 does not populate `Error.message` from `statusText`. Keep existing error codes and messages intact when standardizing constructors; H3 error objects and serialized responses still expose `statusCode` and `statusMessage`, so do not rename reads of those properties or response contracts.

### Accessibility Review

Use WCAG 2.2 AA as the review target for sign-in, feed browsing, post publishing, and account and admin settings. This is a review target, not a claim of conformance.

| Platform | Browser | Assistive technology |
| --- | --- | --- |
| Windows | Chrome (current stable) | NVDA (current stable) |
| Windows | Firefox (current stable) | NVDA (current stable) |
| Windows | Edge (current stable) | Narrator |
| macOS | Safari (current stable) | VoiceOver |

For each available pairing, review keyboard-only navigation and screen-reader names, roles, state, form validation, and interaction results across the scoped workflows. Record the OS, browser, assistive-technology versions, workflows exercised, and any unavailable pairings with the findings; Chromium browser tests are regression checks, not a substitute for this manual review.

## 6. Sync Database Schema

Schema and migrations are applied automatically on application startup by [server/plugins/01.startup.server.ts](../server/plugins/01.startup.server.ts). A fresh database receives [server/assets/schema.surql](../server/assets/schema.surql); later changes run from versioned files in `server/assets/migrations/`.

If startup succeeds, you do not need to run manual `surreal import` commands.

If startup fails, check the app logs and `/api/health`. A failed migration reports its attempted version there; after migrations complete, the health response reports the app version. Resolve the database, migration, or default account issue before retrying startup.

## 7. Add a Database Migration

Group related database changes that ship together into one `YYYY.M.patch.surql` migration rather than creating a new migration for every small schema change. Before a migration is deployed, consolidate its release's pending changes into that migration. After deployment, leave it unchanged and create a migration for the next release. Migrations must be safe to run repeatedly; when revising an undeployed migration, rerun it and the later migration suffix because the refreshed version timestamp controls startup ordering.

Wrap the migration and its version record in one transaction. Use idempotent schema operations, make data backfills update only rows that still need them, and upsert the file version only after its changes succeed:

```sql
BEGIN TRANSACTION;

-- Schema or data changes go here.

UPSERT migration SET version = 'YYYY.minor.patch', time = time::now()
WHERE version = 'YYYY.minor.patch';
COMMIT;
```

Test fresh startup, upgrade from the previous release, replay the consolidated migration, and replay a short migration suffix when one exists. Confirm replay does not duplicate version records or overwrite existing data. For changes to post deletion, also verify that `post.status` becomes `"deleted"` and works when a post with comments is deleted.

## 8. In-App Query Portal

ClassicForum includes a built-in query portal at `/developer/query` (see [app/pages/developer/query.vue](../app/pages/developer/query.vue)) so you can inspect and run queries against your database directly from the application.

- Access is always restricted to authenticated users with the `developer` role, including in development mode (see [app/pages/developer.vue](../app/pages/developer.vue) and [server/api/developer/database/query.ts](../server/api/developer/database/query.ts)).
- Queries that target the `developerQuery` table are blocked to preserve audit integrity (see [server/api/developer/database/query.ts](../server/api/developer/database/query.ts)).

## 9. Default Account

On an empty database, set all three `NUXT_SURREAL_ADMIN_*` values before starting the app. Startup creates the default account with the `moderator`, `admin`, and `developer` roles.

Once the app is running:

1. Sign in with the default account credentials from `.env`.
2. Open `/profile` to confirm authentication is working.
3. Open `/developer/query` to confirm developer access.

If the database already contains an account, leave all three `NUXT_SURREAL_ADMIN_*` values blank. Startup will not create another default account.

## 10. Troubleshooting

- **`Database URL was [...] Check environment variables.`**
    - Verify `NUXT_SURREAL_INFO_TYPE` and `NUXT_SURREAL_INFO_URL` are set correctly.
    - If `NUXT_SURREAL_INFO_TYPE=remote`, ensure `NUXT_SURREAL_INFO_URL` points to an RPC endpoint.

- **`Application startup failed.`**
    - Confirm database connectivity and credentials (`NUXT_SURREAL_INFO_USERNAME`, `NUXT_SURREAL_INFO_PASSWORD`) for remote mode.
    - Confirm namespace/database values match your target (`NUXT_SURREAL_INFO_NAMESPACE`, `NUXT_SURREAL_INFO_DATABASE`).
    - If no accounts exist, set all three `NUXT_SURREAL_ADMIN_*` values so startup can create the required default account.

- **Cannot access `/developer/query`**
    - The active account must include the `developer` role in all environments.

- **`Executing queries against the `developerQuery` table is not allowed.`**
    - This protects the internal query audit trail.
    - Use other read/write queries for diagnostics, but do not target the `developerQuery` table directly.

- **Login/registration appears to work but pages fail to load expected content**
    - Re-check migration startup logs and ensure schema/migrations executed successfully.

## 11. Pull Requests

Keep pull requests focused and use the repository template. It asks for a short summary, test status, and documentation impact.

### CI Checks

`Pipeline` runs type checks, a production build, and integration tests on pull requests and pushes to `dev`.

To prepare a release, commit your source changes first, then commit the dated changelog update. Push that final commit to `dev` and wait for `Pipeline` to pass before tagging it. If the commit changes, push it and wait for `Pipeline` again.

The `Release` workflow runs on `v*` tags. It checks the package version and confirms `Pipeline` passed on the tagged commit, then builds the Linux x64 archive and publishes it with its SHA-256 checksum. Let GitHub Actions build and upload the release files. See the [release skill](../.github/skills/release/SKILL.md) for the full process.

A passing CI run does not verify that another operator can install the app, that live services work, or that production is ready. Check those separately.

Run the same checks locally:

```bash
yarn install --frozen-lockfile
yarn typecheck:golar
yarn typecheck
yarn build
yarn test
```

Repository branch protection must require `Pipeline / Pipeline` before merging; workflow files cannot enable that GitHub setting themselves.

## 12. Release And Versioning

ClassicForum uses `year.major.patch` versions, such as `2026.5.0`, to support a steady release and deployment cadence.

- The current application version is in `package.json`.
- The public Nuxt runtime version is read from `package.json`.
- The first number is the release year.
- The second number increments for a meaningful release line within that year.
- The third number increments for fixes, docs, and small follow-up deployments within that release line.
- At the start of a new year, begin again at `<year>.1.0`.

When follow-up development starts, advance the version in `package.json` and add a matching migration in `server/assets/migrations/`. A transactional version-marker migration is a valid starting point when schema or data changes are not yet scoped; add later changes to that same unreleased migration. This lets existing development databases upgrade and replay the current migration. Never edit a migration for a published version.

Keep [CHANGELOG.md](../CHANGELOG.md) at the latest published release while implementation is in progress; do not add an `Unreleased` or placeholder section. After the patch and its required checks are complete, review changes since the latest tag and add a dated changelog entry describing only verified outcomes in a dedicated final source commit. Push that final commit to `dev`, wait for successful `Pipeline` CI on that exact commit, and then tag and push it. A `v*` tag triggers the separate `Release` workflow, which requires that prior `Pipeline` success before publishing. Verify the resulting GitHub Release after it completes. Production deployment remains separate and requires a fresh backup and explicit approval.

For release-entry wording and completed-ticket coverage, see the [changelog skill](../.github/skills/changelog/SKILL.md).

## It's Running

If everything is configured correctly, the site should be available in your browser and basic flows should work.
