# Ticket 0163: Admin-Curated Community Newsletter

## Status
- State: Planned
- Priority: Medium
- Next: Define newsletter subscriber consent and the issue drafting and sending workflow.

## Goal
Let administrators curate newsletter issues from existing community content and send them to readers who explicitly subscribe.

## Requirements
- [ ] Authorized administrators can draft and preview an issue by selecting eligible published content and adding editorial framing.
- [ ] Issue items link to their canonical content pages; newsletter copies do not replace or duplicate the source content.
- [ ] Only authorized administrators can send issues, and recipients are limited to readers with recorded newsletter consent.
- [ ] Readers can subscribe and unsubscribe, and future sends honor the current consent state.
- [ ] Private, unpublished, deleted, or otherwise ineligible content cannot be included in an issue.
- [ ] Delivery retries do not send the same issue more than once to a recipient.

## Tasks
- [ ] Define subscriber identity, consent capture, confirmation, and unsubscribe behavior, including whether an account is required.
- [ ] Define issue lifecycle, content selection, editorial fields, preview, and whether sent issues have a public archive.
- [ ] Add administrator controls for drafting, previewing, and explicitly sending curated issues.
- [ ] Deliver issues through the existing email spool with recipient-specific idempotency and observable failures.
- [ ] Document the relationship between newsletter consent, notification preferences, and transactional email.
- [ ] Add focused coverage for authorization, content eligibility, consent changes, delivery, and retry behavior.

## Notes
- This is an admin-curated newsletter that showcases existing community content, not an automatically generated activity digest.
- Ticket 0037 covers event-triggered emails for posts by subscribed users; that workflow is distinct from selecting content for a newsletter issue.
- Reuse the email delivery infrastructure from Ticket 0008, but keep newsletter consent explicit and independently manageable.
- Newsletter cadence and automated scheduling remain open decisions; sending an issue is an explicit admin action in the initial scope.

## Relevant Files
- app/pages/admin/settings.vue
- app/pages/profile/preferences.vue
- server/utils/EmailSpool.ts
- server/utils/email.ts
- docs/tickets/completed/0008-user-notification-preferences.md
- docs/tickets/backlog/0037-user-post-email-subscriptions.md

## Progress Log
- 2026-11-30: Ticket created.
