---
name: programming
description: "Use for programming work in this repository: implementing features, fixing bugs, refactoring, debugging, reviewing code, validating SurrealDB schema and migrations, or designing API workflow routes and manager methods. Favor small changes, clear contracts, direct paths, and practical refactoring."
argument-hint: "Optional focus: feature, bug, refactor, debugging, or review"
---

# Programming Principles

The goal is code that is easy to use and easy to follow. You should be able to trace what happens without hunting through layers. Better developer experience is worth a refactor when the improvement is real.

## Work In Small Chunks

1. Start with the behavior that needs to change. Find the code that owns it, its callers, and the nearest useful test. Read `docs/Architecture.md` and related tickets when the change crosses project boundaries.
2. Say what you think is happening and find the smallest check that could prove you wrong.
3. Make one coherent change. Run the closest useful test, typecheck, or lint check before moving on.
4. Keep the change focused. Refactor when it makes the interface, call path, or next change easier. Do not refactor just to make code look different.
5. Recheck files whenever live contents differ from the version you inspected. Treat small, coherent differences as likely developer or formatter edits: preserve them and adapt your patch to the current source; never undo them to recover stale context. If the content appears corrupted or structurally damaged, pause edits and notify the user rather than attempting an unverified repair.

## Make The Contract Clear

- For a simple property shape owned by a domain type, inline it there and reuse it elsewhere with indexed access types such as `Product["billing"]` instead of introducing a named type solely for that property.
- Give each module one clear job and a simple interface. Make its inputs, outputs, errors, and important side effects easy to see.
- Group related state, constants, and functions by responsibility. Keep operations that define, derive, or mutate a piece of state near that state, and avoid interleaving unrelated helpers.
- Keep the path from caller to behavior direct. Do not add layers or helpers just to move code somewhere else. Add them when they name repeated work, contain real complexity, or make the interface easier to use.
- There is no one right programming style for every problem. Use functions, objects, or both. Functions work well for focused operations; objects make sense when state, identity, or lifecycle belong together.
- Keep short function and method signatures on one line; avoid vertical parameter wrapping unless the signature is too long to remain clear on one line.
- Use names that are descriptive but short. Avoid abbreviations that make the reader guess.
- Avoid conditional object spreads with an empty-object fallback to omit optional properties (for example, `...(session.url ? { url: session.url } : {})`). Include optional fields directly when consumers and serializers treat `undefined` the same as absence; use an explicit `if (value !== undefined)` branch when key presence matters. Do not rely on truthiness when only absence should omit a field.
- Prefer established domain types for view-layer data. Reuse an existing type when a UI-only condition can be identified by a stable field; do not add a one-off interface or union just to describe an isolated sentinel or satisfy a local type check.
- Add dedicated interfaces and types for meaningful, reusable domain or API contracts. Inline genuinely simple one-off shapes instead of promoting them into types with no broader value.

## Keep Code Where Its Job Belongs

- Put UI and route composition in `app/`, HTTP behavior in `server/api/`, backend services in `server/utils/`, and shared contracts and helpers in `shared/`.
- Keep each class in a same-named file and use a named export. Put class-based backend utilities and general managers in `server/utils/repos/`, payment-specific classes in `server/utils/payments/`, and function-based helpers or composables in `server/utils/`. Move class-owned stateless helpers into private static members, but keep shared helpers separate.
- Use Nuxt auto-imports for runtime helpers in the matching context: app code can use exports from `app/composables` and `app/utils` without importing them, and server code can use exports from `server/utils`. Check `nuxt.config.ts` for configured `imports.dirs`; do not add redundant imports for auto-imported helpers. Keep app/server boundaries intact, and use explicit imports for modules outside the current context's auto-import directories. Type-only imports may remain explicit to make contracts clear.
- Use `DatabaseQuery` for application data access. Explicitly list selected fields in SurrealQL instead of using `SELECT *`, even when the caller needs every field. When a record ID is already bound, access its fields directly with `$record.field` or use `$record.*` for the full record instead of selecting that same record again. Keep `shared/types/` aligned with `server/assets/schema.surql`, and add a migration when stored-data changes must upgrade existing databases.
- For new tables or other persisted-schema changes, follow the schema-first review gate in the [migrations skill](../migrations/SKILL.md): make and validate only schema and migration edits first, then stop for explicit user review before changing types, queries, APIs, tests, UI, or docs.
- For SurrealQL query patterns, schema details, transaction rules, and migration workflows, follow the dedicated SurrealQL and migrations skills.
- Follow the Nuxt conventions and nearby code. Reuse a pattern when it makes the code clearer; do not introduce another way to do the same thing without a good reason.

## Vue Templates And Markdown

- Use `MarkdownEditor` for editable prose fields that are rendered as Markdown. Keep native text inputs and textareas for values that remain plain text.
- When a conditional component has no structural wrapper, put the condition on a `<template v-if>` instead of adding a DOM wrapper solely to hold it.
- Keep a component's Vue attributes together on one line. Do not split attributes across lines to accommodate a conditional or other formatting concern.
- Use compact Markdown rendering only for dense UI contexts. When compact rendering removes internal content margins, express separation with the parent layout's existing padding and gap utilities rather than adding compensating margins to the Markdown element.

## Map Routes To Workflows

- Treat `docs/API.md` as the API definition index: check it before adding or changing handlers and update the route-table method/path/access/purpose summary when a contract changes. Add a detailed workflow section only when the workflow is genuinely novel and has no materially similar section to extend; otherwise document it in the route inventory and update an existing section only when its contract changes. Detailed contracts use `Request`, `Response`, `Errors`, and `Side effects`, with `Source` and `Tests` links where relevant. Verify behavior against `server/api/` and tests; the index is a map, not the source of truth.
- Prefer concise resource/action paths: keep the resource or scope as a noun segment and the operation as one action segment (for example, `/settings/:id/setup/complete`). Avoid compound action segments such as `/settings/:id/complete-setup`; if an operation needs context, nest that context before the single-word action.
- When user-facing operations have distinct behavior or side effects, give each operation a named API route and a matching domain-manager method. For reports, `report/[id]/resolve` maps to `ReportManager.resolve`, `reopen` to `ReportManager.reopen`, and `remove` to `ReportManager.remove`; topic-scoped routes use the same action names.
- Keep route handlers focused on HTTP concerns: authenticate, enforce broad role requirements, parse the request, collect route IDs, and call the matching manager method. Keep the workflow's database transaction and its state-dependent side effects together in that method.
- Use route guards such as `requireRole` for broad role authorization. Put additional data-scoped checks in the transaction when they depend on database state. For topic reports, moderator routes pass topic scope and SQL verifies the moderator assignment and report membership. An authorized admin can use the global scope without a topic assignment check.
- For moderation manager methods, combine the route's target type and ID at the route boundary, then pass target ID, user ID, and action values as distinct parameters. Bind record IDs as `$target` and `$user`; check stored admin roles in SQL when the admin bypass depends on current database state rather than passing an `isAdmin` snapshot. Keep the broad `requireRole` guard and topic-assignment check. Use target/user terminology locally while preserving stored field names such as `moderation.subject` and `moderatorLog.actor`.
- Avoid one generic `update` endpoint that accepts a status/action to select among materially different workflows. Avoid a generic manager `updateStatus`/`persistDecision` method or generated SQL fragments when those workflows have different validation, transitions, or notifications. Prefer named methods with explicit, self-contained SQL blocks, even if some authorization or SQL is repeated.
- Keep this mapping tied to external workflows, not every manager method. `SettingsManager.update` is called by a settings route; `UserManager.create` is called by registration orchestration; `NotificationManager.send` is a cross-cutting side effect called by domain handlers and does not need its own route.
- Keep class-based backend utilities and general managers in `server/utils/repos/` and payment-specific classes in `server/utils/payments/`; do not add a pass-through manager solely to match a route shape. Report workflows live in `server/utils/repos/ReportManager.ts`; reusable session, user, and notification managers also live under `server/utils/repos/`.

## Check That It Works

- Test what the code does, not only whether the request returned successfully. Include useful success and failure cases, and check the resulting state when a status code is not enough.
- Keep test data isolated, predictable, or unique. Clean it up when it can affect another test in the same run or when deletion is behavior under test; do not clean up solely for cross-run hygiene because the test runner discards its temporary database and media directory.
- During an implementation slice, use the smallest relevant test, probe, typecheck, or lint check. Reserve the full test suite and production build for final validation after the feature is integrated, unless the user requests them or focused results show that broader validation is needed.
- When validating a completed feature integration, use the repository's standard full test command and build rather than a hand-built or selectively filtered substitute; let the standard runner expose its first failure, then use focused follow-ups to diagnose or validate it.
- Before creating an ad hoc test runner, check whether the repository's test command already covers the behavior. Do not duplicate its bootstrap or sequencing unless the standard runner cannot express the needed check; if a focused runner is necessary, state why.
- Expand beyond focused checks when the change's risk or reach requires it, while keeping full-suite and full-build validation at the completed-feature integration stage.
- For disposable SurrealDB schema, migration, or query probes, use `node scripts/surreal-explore.mjs -` with inline code on stdin. The runner supplies a fresh embedded database plus `db` and `assert`, then closes and removes the sandbox. Do not recreate the connection and temporary-database bootstrap in ad hoc scripts or run probes against the app database.

## Changelog Timing

- Do not add changelog entries while a patch is still in progress.
- After the patch is complete and verified, follow the [changelog skill](../changelog/SKILL.md) when preparing the next application version and entry.