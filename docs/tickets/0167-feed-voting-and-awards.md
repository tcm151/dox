# Ticket 0167: Feed Voting and Awards

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Extend the shared vote-target model to support Feed records after Tickets 0146 and 0152 are complete.`

## Dependencies
- [0146](0146-consolidate-shared-content-and-request-types.md): Complete shared content type consolidation before extending content-target types.
- [0152](backlog/0152-split-votes-into-their-own-table.md): Complete shared vote persistence before adding Feed as an engagement target.

## Goal
Enable saved Feed definitions to participate in the platform's standard voting and award workflows, just like other content. Preserve feed following as a separate relationship and reuse existing vote and award rules.

## Requirements
- [ ] Feed definitions are supported targets in the shared vote model; vote categories, aggregates, and the current viewer's vote state persist and return for the Feed itself.
- [ ] Eligible authenticated viewers can vote on and award Feeds using the same authorization, availability, self-engagement, duplicate, balance, token-transfer, and notification rules as comparable content.
- [ ] Feed detail and discovery/list views expose the standard vote and award actions and display current counts and viewer state without revealing private-feed data to unauthorized users.
- [ ] Feed following remains independent of voting and awards, and existing content and poll-response behavior is unchanged.

## Tasks
- [ ] Extend the shared vote target and Feed query/API projections to support Feed-specific vote state and aggregates.
- [ ] Implement Feed awards using the existing award protections, token transfer, and notification behavior.
- [ ] Add standard voting and award controls to Feed detail and relevant Feed previews.
- [ ] Add server and browser coverage for vote transitions, counts, award protections and notifications, and private/public access.

## Notes
- Votes and awards apply to the saved Feed definition, not to the content items it displays.
- Keep Ticket 0010's follow and follower behavior separate; reuse the award behavior established in Ticket 0058.

## Relevant Files
- shared/types/index.ts
- server/utils/ContentManager.ts
- server/utils/repos/FeedManager.ts
- server/api/vote/
- server/api/feed/[id]/
- server/api/post/[id]/award.ts
- server/api/thread/[id]/award.ts
- app/pages/feeds/[id].vue
- app/components/system/previews/FeedPreview.vue
- app/components/system/FeedOptions.vue
- app/components/system/tags/Votes.vue
- tests/parallel/saved-feeds.server.test.ts
- tests/parallel/saved-feeds.browser.test.ts
- tests/parallel/votes.server.test.ts
- tests/sequential/14-voting.server.test.ts

## Progress Log
- 2026-12-02: Ticket created.
