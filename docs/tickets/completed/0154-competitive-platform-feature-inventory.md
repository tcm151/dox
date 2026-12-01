# Ticket 0154: Competitive Platform Feature Inventory

## Status
- State: `Completed`
- Priority: `Medium`
- Next: None

## Goal
Inventory the user-facing capabilities of comparable social, community, publishing, and wiki platforms to clarify functionality people may expect from ClassicForum. Use the findings to inform product decisions without treating competitor features as automatic commitments.

## Requirements
- [x] The comparison covers Reddit, Bluesky, Discord, Discourse, Substack, Ghost (Ghost.io), a representative personal blog setup, and wiki guidance plus a comparable wiki example, with differences in product category made explicit.
- [x] A consistent, sourced comparison describes each platform's core content and community model, common user workflows, and notable functionality; unknown or not-applicable details are labeled rather than inferred.
- [x] The report distinguishes recurring user expectations from category-specific differentiators and maps relevant findings to verified ClassicForum capabilities, gaps, and roadmap items.
- [x] Factual claims include source links and review dates, and the report presents a concise, prioritized set of product implications without authorizing implementation work.

## Tasks
- [x] Define shared comparison dimensions and an evidence approach suitable for both products and platform categories.
- [x] Research the named platforms and document their core workflows, capabilities, and relevant user expectations with sources.
- [x] Synthesize common expectations separately from platform-specific differentiators, noting uncertainty and category mismatches.
- [x] Compare the findings with ClassicForum's current capabilities and roadmap; identify potential opportunities and explicit non-goals.
- [x] A concise, dated report was published and follow-up work was proposed separately.

## Notes
- Cover Reddit, Bluesky, Discord, Discourse, Substack, Ghost (Ghost.io), a representative personal blog, and wiki guidance or examples from Fandom or a comparable service.
- Tickets 0129 and 0134 provide related context on public feature descriptions and wiki-style forum support; neither is a prerequisite.
- Keep recommendations grounded in ClassicForum's self-hosted forum purpose rather than assuming it should reproduce every feature of the compared platforms.
- Potential feature ideas were conditional rather than implementation commitments. Follow-ups approved after the review are tracked separately in Tickets 0161-0165.

## Relevant Files
- docs/API.md
- README.md
- docs/Architecture.md
- docs/Roadmap.md
- app/components/lists/Feed.vue
- app/pages/feed/search.vue
- server/api/feed/search.ts
- app/pages/profile/preferences.vue
- app/pages/profile/filters.vue
- app/pages/topic/[topic]/index.vue
- docs/tickets/0129-complete-public-adoption-entrypoints.md
- docs/tickets/0134-wiki-style-forum-support-epic.md

## Progress Log
- 2026-11-30: Removed the report at the owner's request after the evidence review; this completed ticket remains as the record of the research.
- 2026-11-30: Added Discourse as a direct forum reference and Fandom's official contribution guidance; synthesized category expectations, verified ClassicForum mappings, prioritized implications, and completed the analysis.
- 2026-11-30: Reviewed Kottke.org as a mature one-author blog and the Official Terraria Wiki on wiki.gg; added exploratory observations, source links, and category caveats.
- 2026-11-30: Reviewed official product and help pages for Reddit, Bluesky, Ghost, and Substack; added current platform capabilities and Substack coverage to the analysis.
- 2026-11-30: Used Discord's official Help Center to document server types, forum channels, threads, onboarding, moderation, voice, stages, and polls.
- 2026-11-30: Reviewed one Discord text-channel header and composer read-only; noted channel tools without inspecting messages or member data.
- 2026-11-30: Read-only review of Discord's signed-in Friends page; noted Friends views and group-DM entry point without opening personal data.
- 2026-11-30: Continued Grand Parade review with its publication author archive and search affordance; search results remain unverified.
- 2026-11-30: Reviewed public pages of Grand Parade, a Ghost-powered publication; documented newsletter, archive, tag, and membership patterns.
- 2026-11-30: Reviewed Bluesky hashtag and trending-topic surfaces; distinguished freeform tags from ClassicForum's moderated topics.
- 2026-11-30: Read-only review of Bluesky search controls; documented result categories and advanced filter options without interacting with account content.
- 2026-11-30: Read-only review of Bluesky Discover; recorded feed selection and post actions without capturing account-specific feed names or content.
- 2026-11-30: Reviewed Reddit Explore and cross-type search; documented discovery categories, search scopes, and existing topic-visit data.
- 2026-11-30: Reviewed Reddit Explore categories and recommendation cards; noted a Most Visited sort as a possible reuse of existing topic-visit data.
- 2026-11-30: Reviewed a public post discussion and community page; documented comment search and topic-highlight presentation as candidate ideas.
- 2026-11-30: Captured preliminary Reddit homepage observations and candidate ideas in the working analysis.
- 2026-11-30: Added Ghost (Ghost.io) to the comparison scope; Substack was already included.
- 2026-11-29: Ticket created.
