# Ticket 0144: Improve the Topic Sidebar on Mobile

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Make topic details and actions available on narrow screens without changing the desktop sidebar layout. Use one shared component for both layouts, with a mobile control to collapse the full details panel.

## Requirements
- [x] On narrow screens, a keyboard-accessible control collapses and expands the full details panel and exposes its expanded state.
- [x] The details panel uses the shared `CollapseTransition` when it is hidden or shown.
- [x] When expanded on narrow screens, users can reach the locked status, moderator list, related topics, and rules when present.
- [x] On desktop, topic details and actions remain in the sidebar beside the feed.
- [x] Profile and Request Moderator keep their existing visibility and behavior in both layouts.

## Tasks
- [x] Extract the sidebar content into a reusable topic details component.
- [x] Render that component in the desktop sidebar and make it accessible on narrow screens without duplicating markup.
- [x] Add a mobile-only control for collapsing and expanding the full details panel with `CollapseTransition`; keep rules visible when the panel is expanded.
- [x] Add focused browser coverage for mobile panel behavior and desktop sidebar visibility, then remove the resolved TODOs.

## Notes
- The previous sidebar was hidden at and below `$bp-tablet`; the same details panel is now available behind a mobile disclosure.
- This is a topic-page improvement related to the broader responsive work in Ticket 0139, not a dependency.
- Mobile disclosure controls the full sidebar; rules remain visible within the expanded panel.

## Relevant Files
- app/components/system/TopicDetails.vue
- app/pages/topic/[topic]/index.vue
- tests/parallel/topics.browser.test.ts

## Progress Log
- 2026-12-16: Validated the mobile disclosure and desktop sidebar; completed the ticket.
- 2026-12-16: Switched mobile disclosure to collapse the full details panel; rules remain visible inside it.
- 2026-12-16: Started mobile topic details work after confirming the sidebar is hidden at 390px.
- 2026-11-23: Ticket created.
