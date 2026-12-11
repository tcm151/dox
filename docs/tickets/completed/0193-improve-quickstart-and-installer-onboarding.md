# Ticket 0193: Improve Quickstart and Installer Onboarding

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Make it easier for a new operator to install and start ClassicForum using the production Quickstart and packaged installer.

## Requirements
- [x] The Quickstart provides a clear path from prerequisites and release download through configuration, service startup, and readiness verification.
- [x] The Quickstart explains how to download the latest Linux release and its checksum directly on the target machine, with an optional checksum-verification path.
- [x] The installer guides operators through required configuration and reports actionable errors and next steps when setup or startup fails.
- [x] Onboarding improvements preserve deployment configuration and support custom service names and upgrades, with intentional CLI changes documented.
- [x] The installer guides Ubuntu/Debian operators through Nginx site activation and TLS, with safe handling of existing sites and certificate renewal guidance.
- [x] Installer changes have focused automated coverage, and a fresh WSL installation verifies guided configuration, startup, and browser access.

## Tasks
- [x] Walk through the existing Quickstart and installer, and identify confusing steps, missing guidance, and avoidable setup friction.
- [x] Add commands to download the latest Linux release and checksum on the target machine before verification and extraction.
- [x] Improve the installer prompts, validation, and diagnostics where the walkthrough identifies actionable gaps.
- [x] Update the Quickstart to match the improved workflow and explain how to verify and troubleshoot the initial start.
- [x] Add focused installer tests and record the WSL walkthrough results.

## Notes
- Ticket 0147 tracks the remaining clean-host walkthrough by an independent operator using a published release.
- Ticket 0190 covers the administrator's in-app setup after installation.

## Relevant Files
- docs/Quickstart.md
- docs/Support.md
- scripts/installer.sh
- scripts/test-installer.sh

## Progress Log
- 2026-12-07: Verified guided configuration and browser access on a fresh WSL deployment using the updated installer copied into the 2026.7.1 release. Nginx and TLS were covered by isolated tests, not this walkthrough. Clean-host published-release verification remains in Ticket 0147.
- 2026-12-07: Restricted service naming to install, added restore confirmation and unattended proxy options, and made service and version inspection read-only.
- 2026-12-07: Added command help, separate output streams, non-interactive handling, and cleanup, uninstall, and restore previews.
- 2026-12-07: Added a confirmed uninstall for the deployment, its service, and managed Nginx site.
- 2026-12-07: Added automatic Node discovery, service runtime updates, and simpler install output with optional debug diagnostics.
- 2026-12-07: Added HTTP setup using a VPS IPv4 address, with a path to switch to HTTPS.
- 2026-12-07: Integrated create-only guided configuration into `install --env`.
- 2026-12-07: Added guided Nginx setup, TLS options, renewal guidance, and isolated installer coverage; a clean-host walkthrough remains.
- 2026-12-07: Saved explicit installer service names for reuse and detected existing legacy-default units.
- 2026-12-07: Added create-only guided environment setup for the production Quickstart.
- 2026-12-07: Added latest-release download instructions and an optional checksum-verification path to the Quickstart.
- 2026-12-07: Ticket created.
