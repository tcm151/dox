# Ticket 0250: Make Thread Submission Clear for Visitors

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Give signed-out visitors feedback when they use a publishing action from the Threads, Posts, Links, Galleries, or Recordings feed, without loosening publishing rules.

## Requirements
- [x] Enabled feed actions retain their Submit or Upload labels. Clicking as a signed-out visitor shows a sign-in hint and leaves the visitor on the feed.
- [x] Eligible signed-in members can still open the associated editor from each feed. When publishing is disabled, the feed does not offer the action or suggest that signing in will help.
- [x] Direct editor navigation and publishing retain their existing authentication and publishing checks.

## Tasks
- [x] Use the same signed-out hint for feed publishing actions and align action availability with the existing publishing rules.
- [x] Add focused browser coverage for the click-triggered hint, eligible member navigation, and disabled publishing.

## Notes
- The previous Submit button always navigated to the editor, whose client-side route guard aborts navigation for signed-out visitors. Keep the existing guard and give visitors feedback at the feed button.

## Relevant Files
- app/pages/feed/threads.vue
- app/pages/feed/posts.vue
- app/pages/feed/links.vue
- app/pages/feed/gallery.vue
- app/pages/feed/recordings.vue
- app/pages/editor.vue
- app/utils/session.ts
- app/utils/settings.ts
- server/api/thread/add.ts
- tests/sequential/26-feed-settings.browser.test.ts

## Progress Log
- 2026-12-17: The user reported the full suite and typecheck passing. The sequential feed regression covers guest hints, member navigation to each editor, and hidden actions when thread publishing is disabled.
- 2026-12-17: Extended the browser regression to check that each feed opens the right editor for an ordinary member. The tests have not run.
- 2026-12-17: Feed actions and editor tabs now share named publishing checks. Video and Poll still have separate editor visibility flags.
- 2026-12-17: Moved the buttons back into the feed pages. The session utility still handles clicks.
- 2026-12-17: Kept the Submit and Upload labels. Replaced the inline Threads message with a sign-in hint on click across all five feeds.
- 2026-12-17: Added the guest explanation, shared the publishing check with the editor, and added a browser test. The browser test has not run.
- 2026-12-17: Ticket created.
