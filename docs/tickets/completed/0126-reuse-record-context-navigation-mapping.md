# Ticket 0126: Reuse Record Context Navigation Mapping

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Give inbox, report, and appeal navigation one small, explicit mapping from record context to supported destinations. Reuse record parsing without duplicating delimiter replacements or erasing workflow-specific routing.

## Requirements
- [x] Shared destination construction uses parseRecordId or extractId rather than independently splitting and replacing record-ID delimiters.
- [x] Only supported record tables map to public UI destinations; arbitrary database tables are not assumed to be public routes.
- [x] Notification report contexts continue to open the owner appeal route, and comment contexts retain their existing redirect/anchor behavior.
- [x] Moderator comment-report links continue to navigate to the correct containing discussion and encoded comment anchor.
- [x] Direct content and profile links retain their current destinations, history behavior, and relevant scroll restoration.
- [x] Invalid or unsupported contexts follow an explicit, surfaced error policy rather than silently navigating to a malformed URL.
- [x] Focused mapping and browser tests cover normal content, profiles, report appeals, comments on post/link/gallery discussions, and invalid contexts.

## Tasks
- [x] Compare destination construction in inbox, appeal, and report queue callers.
- [x] Reuse the existing record parser and extract only the genuinely common route mapping.
- [x] Keep workflow exceptions explicit through the smallest useful helper contract rather than a general routing registry.
- [x] Migrate the inspected callers and add destination/anchor regression coverage.

## Notes
- Inbox and email route report notifications to appeals. Comment notifications use the comment redirect, while the report queue can link straight to the discussion anchor.
- Image reports reference `media` records and open the image detail route.
- Not every raw record-type check needs this helper; leave local display-only type checks alone unless reusing the parser clearly improves their contract.
- Completed Ticket 0074 concerns database relationships, and Ticket 0083 covers existing inbox behavior. Preserve that behavior rather than redesigning notification navigation.

## Relevant Files
- shared/utils/records.ts
- shared/utils/recordContext.ts
- shared/utils/notifications.ts
- app/pages/inbox.vue
- app/pages/appeal/[id].vue
- app/components/lists/ReportQueueItem.vue
- server/routes/comment/[id].ts
- server/utils/repos/NotificationManager.ts
- tests/sequential/07-notifications.server.test.ts
- tests/sequential/20-account.browser.test.ts
- tests/sequential/17-reports.server.test.ts
- tests/parallel/navigation.browser.test.ts
- tests/unit/record-context.unit.test.ts

## Progress Log
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the record-context unit cases, notification and comment redirect regressions, and the browser cases for profile and appeal destinations, unsupported contexts, and the updated moderator comment anchor. The disabled notification persistence-failure logging test is separate from route mapping. Closed.
- 2026-12-21: Pipeline run 56 passed on `ad471ca8` with the record-context unit cases and enabled navigation cases. Its notification persistence-failure logging case was disabled. The updated report-anchor locator came later, and run 60 did not reach browser checks.
- 2026-12-18: Shared destination and anchor mapping, including recording comment redirects. Added focused coverage; executable validation is pending.
- 2026-11-17: Ticket created from the developer consistency review as a low-priority consistency improvement. Navigation was not runtime-verified.
