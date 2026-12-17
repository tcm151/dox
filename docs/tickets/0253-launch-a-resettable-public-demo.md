# Ticket 0253: Launch a Resettable Public Demo

## Status
- State: Planned
- Priority: High
- Next: Identify the classicforum.ca systemd unit and verify that its configuration, RocksDB directory, media storage, and credentials are dedicated to the demo.

## Goal
Give visitors a separate site where they can try ClassicForum. Keep the existing example site browse-only.

## Requirements
- [ ] A separate public instance offers a documented way to try posting, replying, and voting with a demo member account or session. Visitor moderation is limited to a seeded practice topic, with no admin or developer access.
- [ ] The demo uses separate data, storage, and secrets, and cannot access production accounts or content. Payments and real outbound email are disabled; public writes have appropriate rate and storage limits.
- [ ] The demo resets daily, and the operator can trigger a manual reset. The demo discloses the schedule and warns visitors not to enter private information. Both reset paths remove trial accounts, sessions, posts, votes, moderation changes, and uploads, restore the fixtures, and leave the personal site untouched.
- [ ] The README and example site's About page identify the interactive demo separately from the browse-only example and link to it after a successful public walkthrough.

## Tasks
- [ ] Verify isolation on the existing host, then seed representative discussions and reports and assign the demo moderator only to the practice topic.
- [ ] Automate reset and recovery for the demo database and media. Both reset paths must refuse to proceed unless the target is confirmed to be the demo service and its dedicated storage. Document the reset time and how the operator can take the demo offline.
- [ ] Verify member and moderator workflows, denied moderation outside the practice topic, denied privileged actions, and both reset paths from a fresh visitor session before publishing links.

## Notes
- The operator reports an existing service at classicforum.ca and will own the demo. Use a separate, isolated service on the existing host; the current deployment's isolation has not yet been verified.
- Tickets 0128 and 0129 covered the browse-only example and adoption path. Keep `forum.tcmdev.ca` and its data unchanged apart from approved About copy and links.
- Ticket 0242 can capture assets independently. Ticket 0254 owns the ClassicForum attribution and metadata, not demo operations.

## Reset Plan

The existing deployment uses the Linux installer, systemd, and embedded RocksDB. Run the reset outside ClassicForum: a daily systemd timer and an operator-only manual trigger both invoke the same one-shot service. Do not expose a reset button or API on the public demo.

1. **Prepare a clean baseline.** On an isolated copy, seed the demo accounts, discussions, practice topic, reports, and sample media. Capture RocksDB and the media together with the app stopped. Keep a protected, checksummed baseline tied to the installed release, with no active sessions or visitor data. Refresh and verify it after a release upgrade.
2. **Check the target before stopping anything.** Require the exact demo unit and verified, resolved database and media paths. Refuse to run if the target is missing, ambiguous, or shared with another service. Prevent overlapping scheduled and manual resets, and stage and verify the replacement before downtime.
3. **Replace only demo data.** Put the demo into maintenance, stop the unit gracefully, and replace the database and uploaded media together. Leave the app release, `.env`, and other services untouched. The installer restore covers RocksDB only; it does not restore or clear uploaded media.
4. **Verify before reopening.** Restart the demo and check `/api/health`, a seeded thread, and a sample media file. If verification fails, keep the demo offline, report the failure to the operator, and retain the prior demo data temporarily for recovery. Restrict access to that data and expire it after the recovery window.
5. **Rehearse on a disposable copy.** Exercise both triggers and confirm that seeded content returns while visitor accounts, sessions, posts, votes, moderation changes, and uploads disappear. Check that a wrong target or invalid baseline is rejected before any changes. Publish the reset time and time zone only after the rehearsal passes.

## Relevant Files
- README.md
- app/pages/about.vue
- docs/Hosting.md
- docs/Backups.md
- docs/.env.example
- scripts/installer.sh

## Progress Log
- 2026-12-17: Confirmed systemd and embedded RocksDB. Outlined baseline creation, guarded restore, health checks, and rehearsal; no reset has been configured or run.
- 2026-12-17: Confirmed the hosting and operator choices, daily and operator-only manual resets, and visitor moderation limited to the seeded practice topic.
- 2026-12-17: Ticket created.
