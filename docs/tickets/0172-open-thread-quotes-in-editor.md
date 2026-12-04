# Ticket 0172: `Open Thread Quotes in the Thread Editor`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Connect the thread Quote action to the editor with its quote target.`

## Goal
Let users compose a thread quote in the standard thread editor instead of the inline composer on the thread detail page.

## Requirements
- [ ] The Quote action opens the thread editor with the selected thread as its quote target.
- [ ] The editor displays the quote target context and submits a new thread linked to that target through the existing quote API.
- [ ] Ordinary thread replies remain in their current flow, and existing quote availability restrictions remain enforced.

## Tasks
- [ ] Load and display the quote target in the thread editor when opened from a thread.
- [ ] Navigate to the editor from the thread Quote action while preserving existing quote availability checks.
- [ ] Submit the composed quote through the existing quote endpoint with the editor's content, tags, and topics.
- [ ] Add focused browser and server coverage for opening the quote editor and creating a linked quote.

## Notes
- Post replies use the editor route with a `replyTo` target; use that flow as the navigation model.
- The existing thread quote endpoint creates a new thread linked to the quoted thread. Related editor work: Ticket 0011.

## Relevant Files
- app/pages/thread/[id].vue
- app/pages/editor/thread.vue
- app/pages/post/[id].vue
- app/pages/editor/post.vue
- server/api/thread/[id]/quote.ts
- tests/parallel/thread.browser.test.ts
- tests/sequential/20-threads.server.test.ts

## Progress Log
- 2026-12-03: Ticket created.
