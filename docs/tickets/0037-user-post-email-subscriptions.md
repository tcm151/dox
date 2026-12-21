# Ticket 0037: Content Submission Alerts

## Status
- State: `In Progress`
- Priority: Medium
- Next: When a configured alert target makes a submission, send a notification.

## Goal
Let readers opt into dedicated alerts for new content submissions by a user, topic or publication. Support in-app and email notification distribution based on these configured alerts.

## Requirements
- [ ] An authenticated reader can enable a bell-marked email alert to a user, topic, or publication; this requires following the target, but remains a separate action.
- [ ] Existing saved target actions do not mean alerts.
- [ ] Readers can manage or remove alerts, and are only for registered accounts at this time. Email only publication email newsletters are separate work.
- [ ] Alerts respect the existing user settings notification preferences, sending in-app and email notifications only when enabled.
- [ ] The initial alert scope includes only posts from the target; additional filters are deferred to Ticket 0243.
- [ ] Email alerts use the existing notification delivery pipeline, with adjustments to support the additional formatting requirements for content.
- [ ] Email alerts do not grant access to paid-only content, media, or private metadata; access remains governed by Ticket 0241.
- [ ] Delivery avoids self-notifications, duplicate emails, and notifications for archived or failed post creations.

## Tasks
- [ ] Define persisted alerts, including the user, topic, or publication target, opt-in and consent state, timestamps, and unsubscribe state.
- [x] Add API endpoints for listing, enabling, and removing creator/publication post email alerts.
- [x] Add a clear bell-marked alert control on user, topic and publication pages.
- [ ] Add email-only signup with explicit consent and account-free unsubscribe.
- [ ] Queue excerpt-and-link notifications for eligible post publications through the existing email spool, without including paid post bodies or protected media.
- [ ] Add focused tests for account/global preference gating, email-only consent and unsubscribe, legacy-save opt-in, eligibility, and duplicate prevention.
- [ ] Document the relationship between alerts, global email preferences, paid-post access, and unsubscribe behavior.

## Notes
- Coordinate with Ticket 0008 so account-linked alerts consume the global notification/email preference model instead of introducing conflicting toggles.
- Following remains separate from email alerts and retains its existing social/feed behavior.
- Initial delivery covers posts without advanced filters; Ticket 0243 tracks those later preferences.
- Ticket 0163 remains the separate workflow for admin-curated community newsletter issues.

## Relevant Files
- app/utils/engagement.ts
- app/components/system/TargetOptions.vue
- app/pages/user/[id]/index.vue
- app/pages/feed/home.vue
- app/components/lists/PublicationHome.vue
- app/pages/profile/preferences.vue
- server/api/post/add.ts
- server/api/user/[id]/save.ts
- server/api/user/[id]/unsave.ts
- server/api/user/[id]/follow.ts
- server/api/topic/[topic]/follow.ts
- server/utils/repos/EngagementManager.ts
- server/utils/repos/NotificationManager.ts
- server/utils/email.ts
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/index.ts
- tests/sequential/07-notifications.server.test.ts

## Progress Log
- 2026-12-16: Consolidated paid-post email confidentiality here; notifications cannot contain gated bodies or protected media.
- 2026-12-15: Set bell-based email opt-in, legacy-save re-consent, single-opt-in email-only alerts, excerpt-and-link delivery, and deferred filters.
- 2026-12-14: Updated following publication and paid-access planning.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-07-21: Ticket created.
