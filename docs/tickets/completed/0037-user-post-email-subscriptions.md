# Ticket 0037: Content Submission Alerts

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Let signed-in readers opt into in-app and email alerts for new posts by a user, tagged with a topic, or published under a publication.

## Requirements
- [x] A signed-in reader can use the bell to opt into alerts for an existing target. User and topic alerts require a follow; publication alerts are a direct opt-in with no separate follow.
- [x] Following or saving a target does not enable an alert. Unfollowing a user or topic removes only that reader's alert, and following again does not restore it.
- [x] Signed-in readers can identify and remove their alerts in the inbox. Account-free email signup and unsubscribe are out of scope.
- [x] Each alert honors the reader's existing in-app and email preferences independently. Email uses the existing notification pipeline and scheduled spool.
- [x] Match new posts against the author, assigned topics, and the post's actual publication association. Additional filters are deferred to Ticket 0243.
- [x] Alert emails include the title and canonical link. Public posts include a text excerpt, which may contain all the text of a short post. Paid posts use only the author-written public excerpt or a membership prompt. Emails never include protected media or private metadata, and alerts never grant paid access.
- [x] A post produces at most one notification per enabled channel per recipient, even when multiple targets match. Do not notify the author or create alerts if publishing fails.

## Tasks
- [x] Persist one alert per reader and target. Delete alerts when the reader or target is hard-deleted.
- [x] Add authenticated API endpoints for listing, enabling, and removing user, topic, and publication alerts.
- [x] Add a clear bell-marked alert control on user, topic and publication pages.
- [x] Load alert state with the signed-in profile and add an inbox view for listing and removing alerts.
- [x] Harden alert management.
  - [x] Validate both mutation bodies and enforce target existence, eligibility, and user/topic follows when saving an opt-in. Limit manual removal to the caller's own alerts.
  - [x] Remove alerts in the same transaction when unfollowing or blocking removes a follow.
  - [x] Hide the publication bell from signed-out readers, give bells accessible labels that reflect their state, and show recognizable target names in the inbox.
- [x] Complete post alert delivery.
  - [x] Match recipients from the persisted post's author, topics, and publication association in one lookup; deduplicate and exclude the author and ineligible recipients.
  - [x] Reuse the notification pipeline for safe post-specific formatting and independent channel preferences. Cover paid-content and media leaks in both HTML and plain text.
  - [x] Queue post alerts in bounded batches and log batch failures without reporting a failed publish after the post has committed.
  - [x] Verify the alert delivery regressions, including batch boundaries and channel preferences.
- [x] Add focused tests for malformed requests, follow enforcement and cleanup, saves not opting in, target matching and deduplication, independent channel preferences, failed publishes, and paid-post email content.
- [x] Update the API inventory and document how target opt-in, global preferences, alert removal, and paid access interact.

## Notes
- Ticket 0008 provides the global channel preferences; use them rather than adding per-alert channel toggles.
- Ticket 0241 owns paid access. Ticket 0243 owns advanced filters. Account-free email signup is separate work; Ticket 0163 covers admin-curated newsletter issues.
- Delivery matches the author, topics, and publication after the post commits. The in-app alert shows the title, and email can also include a safe excerpt. Already-queued emails remain eligible for delivery after archiving.

## Relevant Files
- app/pages/feed/publication.vue
- app/components/system/AlertBell.vue
- app/components/system/previews/TopicPreview.vue
- app/components/system/previews/UserPreview.vue
- app/pages/inbox/alerts.vue
- app/pages/profile/preferences.vue
- app/utils/alerts.ts
- app/utils/session.ts
- docs/API.md
- server/api/profile/alert/
- server/utils/repos/AlertManager.ts
- server/utils/repos/EmailSpool.ts
- server/utils/repos/EngagementManager.ts
- server/utils/repos/NotificationManager.ts
- server/utils/repos/PostManager.ts
- server/utils/repos/TopicManager.ts
- server/utils/repos/UserSettingsManager.ts
- server/assets/schema.surql
- server/assets/migrations/2026.8.2.surql
- shared/types/index.ts
- tests/sequential/07-notifications.server.test.ts
- tests/sequential/09-feeds.server.test.ts
- tests/sequential/15-engagement.server.test.ts
- tests/sequential/21-publication.server.test.ts
- tests/sequential/22-publication.browser.test.ts
- tests/unit/notification-manager.unit.test.ts

## Progress Log
- 2026-12-22: Manual validation passed: opted in using the publication bell, received the post alert email, followed its link to the correct post, and removed the alert from the inbox. The publication bell was hidden when signed out. Ticket completed.
- 2026-12-22: Added browser coverage for publication alert opt-in, successful inbox removal and refresh, and bell visibility after signed-out navigation. Execution is pending.
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the alert opt-in and cleanup API cases and the delivery and email unit regressions. The browser suite does not exercise the publication bell's signed-in and signed-out states or removal from the inbox; those checks remain open.
- 2026-12-22: Pipeline run 63 passed the unit and sequential server phases on `f36478c2`, including alert batches, independent channel preferences, and the corrected rejected-publish fixture. The later homepage browser failure is tracked in Ticket 0248. The email signup mockup does not change this ticket's signed-in scope.
- 2026-12-21: Pipeline run 60 passed the unit phase on `a7e5520c`. The sequential post-alert case received `429` from the topic cooldown before reaching the expected `400` for a missing membership tier. Disabled the cooldown on that test topic only; the fixture change has not run in CI.
- 2026-12-21: Extended the delivery regression to check that enabling both channels produces both alerts and that archiving preserves the same queued email. Tests not run.
- 2026-12-21: Added assertions that rejected publishes leave no post or alerts and that queued email goes to the opted-in reader. Completed the alert workflow notes in the API inventory. Tests not run.
- 2026-12-21: Bounded notification creation at 50 recipients per transaction and kept queued emails eligible after archiving. Added regression cases for batch boundaries and failures. Tests not run.
- 2026-12-21: Added safe email excerpts for public posts and public excerpts or membership prompts for paid posts. Added HTML and plain-text regression cases. Tests not run.
- 2026-12-21: Added author, topic, and publication matching with recipient deduplication and block checks. Added a regression case for overlapping targets and standalone posts. Tests not run.
- 2026-12-21: Added cascade cleanup for deleted readers and targets, simplified the inbox projection, and updated the topic-deletion regression case. Tests not run.
- 2026-12-21: Finished the bell and inbox controls. The alert list shows target names when available and still lets readers remove stale alerts. Updated the alert API tests; builds, tests, and runtime behavior were not verified.
- 2026-12-21: Added server-side opt-in checks and transactional alert removal for unfollows and blocks. Added regression cases for alert requests and user, topic, and publication opt-ins. Tests not run.
- 2026-12-21: Reviewed the alert schema, bell and inbox controls, and initial author-only delivery in a178960d, f8b518c5, and 8222077a. Confirmed direct publication opt-in for signed-in readers. Planned server-side opt-in and unfollow fixes before expanding delivery. Source review only; no tests run.
- 2026-12-16: Consolidated paid-post email confidentiality here; notifications cannot contain gated bodies or protected media.
- 2026-12-15: Set bell-based email opt-in, legacy-save re-consent, single-opt-in email-only alerts, excerpt-and-link delivery, and deferred filters.
- 2026-12-14: Updated following publication and paid-access planning.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-07-21: Ticket created.
