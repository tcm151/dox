# Ticket 0166: Model Mixed User Archetypes in Hosting Benchmarks

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define archetype pacing, mix configuration, and per-stage assignment before implementation.

## Goal
Replace the benchmark's identical read-polling sessions with a configurable mix of user behaviors. Keep the current workload available as a baseline so operators can compare results and understand what the mixed workload represents.

## Requirements
- [ ] A benchmark profile can configure a weighted mix of user archetypes, with deterministic assignment and clear validation of invalid mixes.
- [ ] The runner supports read-only browsers, voting lurkers, commenters, posters, conversationalists, and topic explorers with explicit pacing and bounded activity.
- [ ] Poster bursts and multi-user thread conversations use temporary accounts, have finite limits, and leave no test-created content behind after cleanup.
- [ ] Reports include per-archetype population and request counts alongside the existing aggregate latency and resource results.
- [ ] Profiles without an archetype mix preserve the current uniform read workload, and the Hosting guide explains the archetypes, workload assumptions, and limits of the resulting estimates.

## Tasks
- [ ] Define each archetype's actions, think times, write rates, burst limits, and assignment behavior across ramp stages.
- [ ] Add profile configuration and validation for the archetype mix while retaining the existing workload as a selectable baseline.
- [ ] Implement bounded, authenticated read and write flows using the current API contracts; add cleanup for content created during a run.
- [ ] Report per-archetype activity and add focused tests for assignment, workload bounds, compatibility, and cleanup.
- [ ] Update the profile example and Hosting guide to show how to configure and interpret a mixed workload.

## Notes
- Ticket 0131 documents the current Hosting guidance. Treat archetype results as a more representative benchmark workload, not a capacity guarantee or a general-purpose load-testing program.
- Two useful additions beyond the proposed lurker, commenter, poster, and conversationalist types are a read-only casual browser and a topic explorer that varies feed paths. Keep moderator/admin actions separate from this initial mix because they use privileged workflows.
- Keep the existing optional image-upload workload independent unless a later decision assigns it to a specific archetype.

## Relevant Files
- scripts/hosting-benchmark/options.mjs
- scripts/hosting-benchmark/profile.example.json
- scripts/hosting-benchmark/runner.mjs
- scripts/hosting-benchmark/accounts.mjs
- scripts/hosting-benchmark/reporting.mjs
- docs/Hosting.md
- docs/API.md

## Progress Log
- 2026-12-01: Ticket created.
