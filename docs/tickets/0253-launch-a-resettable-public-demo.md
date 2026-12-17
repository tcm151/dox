# Ticket 0253: Launch a Resettable Public Demo

## Status
- State: Planned
- Priority: High
- Next: Decide where the demo will run, who will run it, how often it resets, and what the demo moderator can access.

## Goal
Give visitors a separate site where they can try ClassicForum. Keep the existing example site browse-only.

## Requirements
- [ ] A separate public instance offers a documented way to try posting, replying, and voting with a demo member account or session. Visitors can also try moderation on seeded demo content without admin or developer access.
- [ ] The demo uses separate data, storage, and secrets, and cannot access production accounts or content. Payments and real outbound email are disabled; public writes have appropriate rate and storage limits.
- [ ] The demo discloses its reset schedule and warns visitors not to enter private information. A verified reset removes trial accounts, sessions, posts, votes, moderation changes, and uploads, restores the fixtures, and does not affect the personal site.
- [ ] The README and example site's About page identify the interactive demo separately from the browse-only example and link to it after a successful public walkthrough.

## Tasks
- [ ] Set up isolated hosting and seed representative discussions, reports, and least-privilege demo roles.
- [ ] Automate reset and recovery for the demo database and media; document who operates the instance and how to take it offline if needed.
- [ ] Verify member and moderator workflows, denied privileged actions, and a full reset from a fresh visitor session before publishing links.

## Notes
- Tickets 0128 and 0129 covered the browse-only example and adoption path. Keep `forum.tcmdev.ca` and its data unchanged apart from approved About copy and links.
- Ticket 0242 can capture assets independently. Ticket 0254 owns the ClassicForum attribution and metadata, not demo operations.

## Relevant Files
- README.md
- app/pages/about.vue
- docs/Hosting.md
- docs/Backups.md
- docs/.env.example

## Progress Log
- 2026-12-17: Ticket created.
