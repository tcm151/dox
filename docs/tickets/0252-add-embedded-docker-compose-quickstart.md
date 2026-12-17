# Ticket 0252: Add Embedded Docker Compose Quickstart

## Status
- State: In Progress
- Priority: High
- Next: Build the image on a Linux x64 Docker host, then check clean startup, administrator sign-in, and persistence.

## Goal
Let people try ClassicForum locally with Docker Compose without installing Node.js or systemd on the host. Keep the existing Linux installation for public sites.

## Requirements
- [ ] From a clean Docker Compose host, one documented startup command runs a pinned ClassicForum version with embedded SurrealDB and no separate database service. `/api/health` reports the app and database ready.
- [ ] The example defaults to local-only access, documents how to set initial administrator credentials without committing or shipping a usable password, and persists the database and uploaded media across container recreation.
- [x] The README and Quickstart link to the example and document prerequisites, supported platforms, logs, stopping, and the distinction between preserving and deleting trial data.
- [x] Documentation distinguishes a local trial from the supported production install path and does not present the default example as a public deployment.

## Tasks
- [ ] Establish a reproducible app image or build path for the supported Linux platform using the existing release or build conventions.
- [x] Add the single-service Compose example and minimal environment configuration.
- [ ] Walk through clean Compose startup, administrator sign-in, and data persistence after recreation; then document the verified setup.

## Notes
- Ticket 0147 tracks independent validation of the Linux/systemd install, not this container trial. Ticket 0193 covers the completed installer onboarding work.

## Relevant Files
- README.md
- docs/Quickstart.md
- examples/compose/README.md
- examples/compose/compose.yaml
- examples/compose/Dockerfile
- examples/compose/.env.example
- examples/compose/.dockerignore
- .github/workflows/release.yml
- scripts/stage-release.mjs

## Progress Log
- 2026-12-17: Added the local Compose example using the `2026.8.1` release and its SHA-256 checksum. Checked the source and release metadata. The image build, startup, sign-in, and persistence checks are still pending.
- 2026-12-17: Ticket created.
