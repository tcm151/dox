# Ticket 0243: Customize Publication Email Subscription Filters

## Status
- State: Deferred
- Priority: Medium
- Next: Define filter modes and empty-selection behavior for topics and content types.

## Dependencies
- [0037](../0037-user-post-email-subscriptions.md): The initial publication email subscription and delivery workflow must exist first.

## Goal
Let subscribers customize which creator or publication posts trigger email notifications, independently from membership access to the posts.

## Requirements
- [ ] Subscribers can configure topic and content-type filters for each creator or publication subscription.
- [ ] Topic filters and content-type filters can be configured independently without changing the subscription target.
- [ ] New and existing subscriptions continue to receive all eligible posts until the subscriber explicitly changes a filter.
- [ ] The UI and API distinguish all, selected, and disabled filter modes; an empty selection never silently becomes an all-post subscription.
- [ ] Filters affect notification eligibility only and never grant or remove access to public or paid content.
- [ ] Matching a post through multiple saved users or publication subscriptions does not send duplicate emails to the same recipient.
- [ ] Only supported topic and content-type identifiers are accepted and persisted.

## Tasks
- [ ] Define filter state and empty-selection behavior for topic and content-type preferences.
- [ ] Add per-subscription preference controls and persistence for creator and publication subscriptions.
- [ ] Apply topic and content-type filters to post notification matching.
- [ ] Preserve the existing all-post behavior for subscriptions without explicit filters.
- [ ] Add focused coverage for combinations of filters, empty selections, multiple matching subscriptions, and entitlement independence.
- [ ] Document how subscription filters interact with global email preferences and paid-post access.

## Notes
- Ticket 0037 initially sends all eligible regular posts and defers topic and content-type filters.
- Ticket 0241 owns paid-post entitlement; selecting a notification filter never grants access to the gated body or media.

## Relevant Files
- app/components/system/TargetOptions.vue
- app/pages/profile/preferences.vue
- app/pages/user/[id]/index.vue
- app/pages/feed/home.vue
- app/components/lists/PublicationHome.vue
- server/utils/repos/NotificationManager.ts
- server/utils/email.ts
- shared/types/index.ts
- tests/sequential/07-notifications.server.test.ts

## Progress Log
- 2026-12-15: Ticket created.
