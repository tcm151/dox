# Ticket 0161: Improve Topic Pin Discovery

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Make pinned content easier to recognize and let readers collapse the section when they want more room for the regular topic feed.

## Requirements
- [x] Topic pins appear in a clearly labeled section before the regular feed.
- [x] When pins exist, readers can collapse and expand the section with a keyboard-accessible control that exposes its expanded state.
- [x] The section starts expanded, preserving the current visibility of pinned content; collapsing it changes presentation only, not pin status, permissions, or feed contents.
- [x] When a topic has no pins, no empty section or collapse control is rendered.

## Tasks
- [x] Add a visible section heading and accessible collapse/expand control to the topic page.
- [x] Preserve the existing pin previews, returned ordering, and responsive layout.
- [x] Add focused browser coverage for populated and empty pin sections, initial expanded state, and collapse/reopen behavior.

## Notes
- Ticket 0007 completed pin creation, governance, and display; this ticket changes presentation only.
- Keep this separate from Ticket 0144, which covers the topic details sidebar and collapsible rules.
- Reddit's observed Community highlights section groups pinned items and can be collapsed. Use it as a presentation reference, not as a requirement to copy its ranking or community features.
- Do not persist the collapsed state or add a new account preference in this scope.

## Relevant Files
- app/pages/topic/[topic]/index.vue
- tests/parallel/topics.browser.test.ts

## Progress Log
- 2026-12-16: Added the collapsible Featured pin section and browser coverage; focused tests pass.
- 2026-11-30: Ticket created.
