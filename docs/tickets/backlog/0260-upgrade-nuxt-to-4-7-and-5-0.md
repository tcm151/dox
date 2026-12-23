# Ticket 0260: Upgrade Nuxt to 4.7 and 5.0

## Status
- State: Deferred
- Priority: Medium
- Next: Review the Nuxt 4.7 release notes and confirm compatible versions of the modules and build tooling used by ClassicForum.

## Goal
Upgrade ClassicForum to Nuxt 4.7 first, then to Nuxt 5.0. Validate 4.7 independently so any regressions introduced by the major upgrade are easier to isolate.

## Requirements
- [ ] Nuxt 4.7 and 5.0 each pass `yarn typecheck` and the full `yarn test` suite before the next stage or release.
- [ ] Both versions preserve server-rendered public routes, client-rendered administration routes, authentication and middleware behavior, and API responses.
- [ ] The packaged production server starts on the supported Node runtime, reaches database readiness at `/api/health`, and serves the app and static assets.
- [ ] Any changed setup, build, or hosting requirements are documented before releasing the corresponding upgrade.

## Tasks
- [ ] Check the upstream release and migration guides for each target, including Node, Vue, Nitro, Vite, Nuxt modules, and test-tool compatibility.
- [ ] Upgrade to 4.7, updating the lockfile and any required companion packages or config. Run the acceptance checks and record the results before starting 5.0.
- [ ] Upgrade from the verified 4.7 baseline to 5.0. Apply the required migration changes and repeat the acceptance checks.
- [ ] Document any changes to contributor setup, application structure, or production hosting requirements.

## Notes
- The current Nuxt range is `^4.6.3`. Use stable releases for both stages.
- Keep this upgrade separate from Ticket 0259 so framework and database regressions can be isolated.

## Relevant Files
- package.json
- yarn.lock
- nuxt.config.ts
- scripts/test-runner/index.mjs
- scripts/stage-release.mjs
- docs/Architecture.md
- docs/Contributing.md
- docs/Quickstart.md

## Progress Log
- 2026-12-17: Ticket created.
