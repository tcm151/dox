# Ticket 0244: Add Tiered Publication Membership Access

## Status
- State: Deferred
- Priority: Medium
- Next: Define tier changes and their effective access dates before implementing tier transitions.

## Dependencies
- [0241](../0241-gate-paid-posts-by-publication-membership.md): Baseline membership-based publication access and its lifecycle must exist first.

## Goal
Use the shared membership tier ladder to restrict selected publication content to a minimum tier.

## Requirements
- [x] Membership Products reference a tier in the server-wide `subscriptionTier` ladder through `fulfillment.tier`.
- [ ] Any supported publication content can require a minimum tier from that same ladder through `publicationContent.requiredTier`.
- [ ] A member at level N can access content requiring level N or lower; a lower tier cannot access content requiring a higher tier.
- [ ] Access checks use the reader's verified, active membership and the content's required tier.
- [ ] Tier access is enforced consistently for post bodies, server-rendered pages, APIs, attached media, and private metadata.
- [ ] Tier upgrades and downgrades change access only according to a documented effective-date policy.
- [ ] Existing memberships retain their access when higher-tier content rules are introduced.
- [ ] Tests cover cross-publication isolation, tier inheritance, insufficient tiers, membership expiry, and tier changes.

## Tasks
- [x] Add the shared tier catalog and allow membership Product drafts to reference a tier through `fulfillment.tier`.
- [ ] Define tier changes and their effective access dates using the shared tier ladder.
- [ ] Extend publication-content associations to represent the required tier.
- [ ] Add owner controls for assigning a minimum tier to publication content.
- [ ] Enforce minimum-tier authorization across all content and media delivery paths.
- [ ] Add focused tests for tier inheritance, authorization boundaries, migrations, and membership transitions.
- [ ] Document how tiered content relates to the initial single paid level in Ticket 0241.

## Notes
- The server-wide tier catalog is shared by membership Products and publication content; this ticket adds content-level tier assignment and enforcement.
- Higher tiers inherit access to all lower-tier posts; each gated post can require a minimum tier.
- No publication-specific membership Product type or second subscription ladder is introduced.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/PostManager.ts
- server/utils/payments/SubscriptionManager.ts
- server/api/post/[id]/index.ts
- app/pages/post/[id].vue
- tests/parallel/

## Progress Log
- 2026-12-15: Implemented shared tier administration and membership Product tier selection; publication-content tiering and access enforcement remain deferred.
- 2026-12-15: Ticket created.
