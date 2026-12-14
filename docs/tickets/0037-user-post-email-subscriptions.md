# Ticket 0037: User Post Email Subscriptions

## Status
- State: Planned
- Priority: Medium
- Next: Define free email subscription consent, confirmation, and unsubscribe behavior.

## Dependencies
- [0240](0240-support-single-and-multi-author-publications.md): Publication-scoped subscriptions need a publication identity and post relationship.

## Goal
Let readers opt into email for new eligible public posts by a creator or publication. Support both account-linked and free email-only subscriptions, with optional topic filtering.

## Requirements
- [ ] Readers can create, edit, disable, and remove email subscriptions to a creator or publication; free subscriptions can be email-only or linked to an account.
- [ ] Each subscription supports all eligible posts from its target or posts matching selected topics.
- [ ] Email-only subscriptions record explicit consent and provide an unsubscribe path that does not require an account.
- [ ] Email delivery triggers when a target publishes a matching post, respecting account email state and global preferences for account-linked subscriptions and recorded consent for email-only subscriptions.
- [ ] Free email subscriptions do not grant paid-post access or deliver the full content of paid-only posts.
- [ ] Delivery avoids self-notifications, duplicate emails, and notifications for archived or failed post creations.

## Tasks
- [ ] Define the persisted subscription model, including an account or email subscriber, creator or publication target, delivery scope, selected topics, consent state, and timestamps.
- [ ] Add API endpoints for listing and mutating creator/publication post email subscriptions.
- [ ] Add user-facing controls on profile and publication surfaces to manage subscriptions.
- [ ] Hook post creation into subscription matching and email delivery through the existing email utility.
- [ ] Add focused tests for matching rules, consent, unsubscribe, opt-out behavior, and duplicate prevention.
- [ ] Document how account-linked and email-only subscriptions interact with global notification preferences.

## Notes
- Coordinate with Ticket 0008 so account-linked subscriptions consume the global notification/email preference model instead of introducing conflicting toggles.
- Existing follow mechanics should inform the UX, but subscribing to email updates may need to remain distinct from following a user or topic.
- Initial scope assumes regular posts only; include threads or media later only if product requirements expand.
- If selected topics are empty in topic-filtered mode, the UI/API should reject the subscription or treat it as disabled rather than silently emailing all posts.
- Paid post access requires an account and is covered by Ticket 0241; email subscription alone never grants access.
- Ticket 0163 remains the separate workflow for admin-curated community newsletter issues.

## Relevant Files
- app/utils/engagement.ts
- app/pages/user/[id]/index.vue
- app/pages/publication/[id].vue
- app/pages/profile/preferences.vue
- server/api/post/add.ts
- server/api/user/[id]/follow.ts
- server/api/topic/[topic]/follow.ts
- server/utils/email.ts
- shared/types/index.ts

## Progress Log
- 2026-12-14: Updated following publication and paid-access planning.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-07-21: Ticket created.
