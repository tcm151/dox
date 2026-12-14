---
name: migrations
description: "Use when changing or validating ClassicForum SurrealDB schemas, migrations, data upgrades, or migration versions."
argument-hint: "Optional focus: schema, migration, data backfill, or validation"
---

# Schema And Migrations

Use this workflow for SurrealDB schema and stored-data changes.

## Sources

- `server/assets/schema.surql` defines fresh databases; `server/assets/migrations/` upgrades existing ones.
- Keep `shared/types/` aligned with stored fields and record references.
- Read `docs/Architecture.md` and `docs/SurrealDB.md` for startup and database behavior. Check `server/utils/migrations.ts` before changing the runner.

## Workflow

1. Check `git status --short`. Inspect the schema, shared types, migrations, app version, and relevant ticket; preserve existing edits.
2. Keep fresh installs and upgraded databases equivalent for the changed contract. Design upgrades from the immediately previous released schema and its supported data, not from intermediate development schemas. Inspect the current migration and release version before editing; only consolidate into the active unreleased migration. Add a forward migration for released versions.
3. For a new table or any other persisted-schema change, make the first edit phase schema-only: change `server/assets/schema.surql` and the relevant migration, but do not edit shared types, query callers, APIs, managers, tests, UI, or docs.
4. Plan data transitions and backfills before tightening constraints or removing fields. Validate fresh schema, upgrade from the immediately previous released schema, and migration replay with representative data in a disposable database.
5. Present only the schema and migration changes for user review, then stop until explicit approval. Do not begin dependent implementation while awaiting review.
6. After approval, update shared types and dependent application code, tests, and docs as required. Validate each implementation slice with focused tests and typechecks; reserve the full suite and production build for final validation after the feature is integrated, unless broader validation is needed to investigate a failure.

## Development Database Drift

- Do not add migration branches or compatibility steps solely to handle a local database changed by intermediate, unreleased development work. Such a database is not an upgrade source contract.
- If a development database diverges from the expected previous release, repair it manually with the developer/admin query or rebuild it from the previous release, then validate the migration against that release baseline.
- Keep migration backfills for data that can genuinely exist in the previous released version; do not omit those transformations in the name of a clean migration.

## Fresh Schema

- Use table and function comment banners. Match nearby formatting for fields, queries, and events.
- Use explicit types, `option<T>` for optional fields, and `record<table>` for references. Follow existing `ASSERT`, `REFERENCE`, default, computed-field, and event patterns.

## Migrations

- Match fresh-schema statement formatting; do not copy its table banners into migrations.
- Put a concise, one-line `--` rationale before each logically scoped upgrade block.
- Wrap changes and the version update in `BEGIN TRANSACTION;` and `COMMIT;`.
- Make migrations replay-safe. Use conditional schema operations where supported and make data changes tolerate replay.
- When follow-up development starts, create the migration matching the bumped `package.json` version so existing development databases can upgrade and replay it. A marker-only transaction with a replay-safe `UPSERT` is a valid starting point before schema or data changes are scoped; add any later changes to that same unreleased migration.
- Backfill existing records when new required fields or representations need values. To remove a `SCHEMAFULL` field, redefine it as `option<T>`, migrate any values, unset it, then remove its definition; verify the sequence in a disposable database.
- Fresh databases apply `schema.surql` with the app version. Existing databases apply newer migrations in version order; startup fails readiness if a migration fails.
- The developer replay route runs only the migration matching the app and database versions. Keep the active migration replay-safe from its expected previous-release baseline; do not make it accommodate arbitrary local schema drift.

## Validation

- Use `node scripts/surreal-explore.mjs -` for disposable probes. It provides `db` and `assert`; never use the app database.
- For upgrades, apply the immediately previous released schema/version with representative old data, run the migration, and check schema/data/version. Do not use a partially migrated development database as the upgrade fixture; adjust it manually through the admin query or rebuild it from the baseline.
- For fresh-schema changes, apply the full schema and assert the affected fields, indexes, events, references, or computed behavior.
- During the schema-review phase, keep validation to disposable database probes and do not add or modify application tests. After explicit approval, add and run tests for dependent application behavior.
- Run focused tests for changed application behavior and `yarn typecheck` when TypeScript or Vue code changes. Run the full suite and production build when validating the completed feature integration, not automatically for each schema or implementation slice.
- Follow `.github/skills/surrealql/SKILL.md` for query conventions and `docs/SurrealDB.md` for deployment details.
