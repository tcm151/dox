# Ticket 0037: User Post Email Subscriptions

## Status
- State: Planned
- Priority: Medium
- Next: Define subscription persistence and the explicit bell-based opt-in flow.

## Goal
Let readers opt into excerpt-and-link email updates for new regular posts by a creator or publication. Support account-linked and free email-only subscriptions without conflating notifications, follows, or paid-content access.

## Requirements
- [ ] An authenticated reader can enable a bell-marked email subscription to a user or publication; following a user remains a separate social/feed relationship.
- [ ] Existing saved-user relationships do not send email until the reader explicitly opts in through the bell; legacy saves alone are not email consent.
- [ ] Readers can manage or remove subscriptions; free email-only subscriptions work without an account and never grant paid-post access.
- [ ] Account-linked subscriptions respect the global email-notification preference; email-only subscriptions record explicit single-opt-in consent, begin delivery immediately, and include an unsubscribe path that requires no account.
- [ ] The initial subscription scope includes all eligible regular posts from its target; topic and content-type filters are deferred to Ticket 0243.
- [ ] Notification emails contain an excerpt and canonical link only, never a full post body or protected media, including when sent to paid subscribers. Paid-only posts may notify all opted-in readers using the author-written public excerpt; if none is supplied, use only the title and a membership prompt.
- [ ] Email subscriptions do not grant access to paid-only content, media, or private metadata; access remains governed by Ticket 0241.
- [ ] Delivery avoids self-notifications, duplicate emails, and notifications for archived or failed post creations.

## Tasks
- [ ] Define persisted subscriptions, including the account or email subscriber, creator or publication target, opt-in and consent state, timestamps, and unsubscribe state.
- [ ] Add API endpoints for listing, enabling, and removing creator/publication post email subscriptions.
- [ ] Add a clear bell-marked subscription control on user and publication surfaces; require an explicit opt-in for legacy saved users.
- [ ] Add email-only signup with explicit consent and account-free unsubscribe.
- [ ] Queue excerpt-and-link notifications for eligible post publications through the existing email spool, without including paid post bodies or protected media.
- [ ] Add focused tests for account/global preference gating, email-only consent and unsubscribe, legacy-save opt-in, eligibility, and duplicate prevention.
- [ ] Document the relationship between subscriptions, global email preferences, paid-post access, and unsubscribe behavior.

## Notes
- Coordinate with Ticket 0008 so account-linked subscriptions consume the global notification/email preference model instead of introducing conflicting toggles.
- Ticket 0058 established saved users as a distinct subscription state. This ticket adds an explicit email opt-in; historical saved-user records do not imply consent.
- Following remains separate from email subscriptions and retains its existing social/feed behavior.
- Initial delivery covers regular posts without topic or content-type filters; Ticket 0243 tracks those later preferences.
- Email-only subscriptions use single opt-in, but must make consent explicit and provide account-free unsubscribe.
- Paid post access requires an account and is covered by Ticket 0241; email subscription alone never grants access.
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
- 2026-12-15: Set bell-based email opt-in, legacy-save re-consent, single-opt-in email-only subscriptions, excerpt-and-link delivery, and deferred filters.
- 2026-12-14: Updated following publication and paid-access planning.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-07-21: Ticket created.
