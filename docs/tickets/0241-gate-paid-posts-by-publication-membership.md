# Ticket 0241: Gate Paid Posts by Publication Membership

## Status
- State: Planned
- Priority: Medium
- Next: Define how verified membership tiers authorize publication content and enforce those checks across delivery paths.

## Dependencies
- [0240](0240-support-single-and-multi-author-publications.md): Publication ownership and contributor authorization must exist before gated publication content.

## Goal
Let an installation's membership tiers grant access to publication content at the matching tier. Keep gated content inaccessible to readers who do not have the required entitlement.

## Requirements
- [ ] Any supported content can be associated with the publication and designated as public or tier-gated.
- [ ] Membership Products and gated content use the same server-wide `subscriptionTier` ladder; a membership at level N grants access to content requiring level N or lower.
- [ ] The initial deployment has one publication per server; no separate publication membership or checkout model is introduced.
- [ ] Only the content's author, authorized publication managers, administrators, and accounts with a verified active membership at the required tier can access its full gated content.
- [ ] A paid subscription requires a ClassicForum account; an email-only free subscription does not grant paid access.
- [ ] Readers without access do not receive the full paid post body, attached media, or private metadata through server-rendered pages or APIs.
- [ ] Each paid post can expose an author-written public excerpt; without one, readers without access see only the title and a membership prompt, not an automatically clipped body excerpt.
- [ ] Email notifications contain an excerpt and link only; no email, including one sent to a paid subscriber, contains the gated post body or protected media.
- [ ] Scheduled cancellation and renewal failure preserve access through the already-paid period; access ends after expiry unless a successful renewal extends it.
- [ ] A confirmed successful full refund ends access; a pending or failed refund does not revoke access before the refund succeeds.
- [ ] Public posts remain readable without a paid subscription.

## Tasks
- [ ] Define tier-based entitlements, paid-period lifecycle, refund cutoff, and author-written public preview.
- [ ] Integrate membership Products and publication access with verified payment lifecycle records.
- [ ] Enforce authorization consistently in post reads, APIs, server-rendered responses, and any attached-media delivery paths.
- [ ] Add reader-facing paid-post and subscription states without exposing protected content.
- [ ] Add focused tests for authorized and unauthorized access, subscription state changes, and content/media leakage.
- [ ] Document tier-based access rules and their relationship to free email subscriptions.

## Notes
- Paid members need a ClassicForum account and an active, verified membership whose tier meets the content's required tier.
- Ticket 0037 covers free email delivery and subscriptions; email subscriptions must not bypass paid-post access.
- The shared tier ladder is used by membership Products and publication content. Ticket 0244 tracks applying higher tiers to selected content; higher membership tiers inherit lower-tier access.
- The shared subscription-tier catalog and membership Product tier selection are implemented as groundwork; publication-content associations and gated-content enforcement remain outstanding.
- A paid-post email may go to any opted-in subscriber, but contains only the author-written public excerpt and link; if no excerpt exists, it contains the title and membership prompt.
- Scheduled cancellation and renewal failure retain access through the paid-through date. A confirmed successful full refund revokes access; pending or failed refunds do not.
- Ticket 0245 tracks future publication-author compensation. Revenue attribution and payout handling are not defined by this access ticket.
- Membership Product pricing and billing intervals remain server-owned catalog settings; gated-content enforcement is not part of the initial tier-catalog slice.
- The current Stripe integration is test-mode only; this ticket does not authorize live payment processing.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/utils/repos/PostManager.ts
- server/api/post/[id]/index.ts
- app/pages/post/[id].vue
- server/utils/
- tests/parallel/

## Progress Log
- 2026-12-15: Implemented the shared tier catalog and membership Product tier selection as groundwork; publication access remains unimplemented.
- 2026-12-15: Set shared membership/content tiers, author-written previews, paid-period and refund cutoffs, and deferred higher-tier content enforcement.
- 2026-12-14: Ticket created.
