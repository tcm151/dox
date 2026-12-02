# Ticket 0164: Guided Topic Onboarding

## Status
- State: Deferred
- Priority: Low
- Next: Define the recommended-topic source and first-run trigger.

## Goal
Help new members find relevant discussions by choosing topics to follow during an optional first-run onboarding flow.

## Requirements
- [ ] New members can choose one or more active topics to follow during onboarding.
- [ ] Topic choices use the existing follow relationship and do not grant roles or change topic access.
- [ ] Onboarding can be skipped and does not block registration or normal app use.
- [ ] A completed or skipped onboarding flow is not forced again on every login.
- [ ] Members can change their topic follows later through existing topic controls.

## Tasks
- [ ] Define how recommended topics are selected and whether administrators can curate the recommendations.
- [ ] Choose the first-run entry point and the behavior for skipping, returning, or completing onboarding.
- [ ] Build the topic selection flow using the existing follow API.
- [ ] Add focused browser and API coverage for selected topics, skipping, revisit behavior, and registration compatibility.

## Notes
- This is a low-priority discovery improvement, not a role or permission system.
- Ticket 0133 covers invite-only registration; onboarding must preserve the configured registration restrictions.
- Saved feed presets are tracked separately in Ticket 0010.

## Relevant Files
- app/pages/feed/home.vue
- app/utils/engagement.ts
- server/api/topic/[topic]/follow.ts
- tests/parallel/topics.browser.test.ts

## Progress Log
- 2026-11-30: Ticket created.
