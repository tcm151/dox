# Ticket 0241: Gate Paid Posts by Publication Membership

## Status
- State: In Progress
- Priority: Medium
- Next: Confirm whether paid-post email delivery is in scope before closing this ticket.

## Goal
Let an installation's membership tiers grant access to publication content at the matching tier. Keep gated content inaccessible to readers who do not have the required entitlement.

## Requirements
- [x] Posts, links, galleries, and recordings can be associated with the publication and designated as public or tier-gated; community threads are not publication content.
- [x] Membership Products and gated content use the same server-wide `subscriptionTier` ladder; a membership at level N grants access to content requiring level N or lower.
- [x] The initial deployment has one publication per server; no separate publication membership or checkout model is introduced.
- [x] Only the content's author, authorized publication managers, administrators, and accounts with a verified active membership at the required tier can access its full gated content.
- [x] A paid subscription requires a ClassicForum account; an email-only free subscription does not grant paid access.
- [x] Readers without access do not receive the full paid post body, attached media, or private metadata through server-rendered pages or APIs.
- [x] Each paid post can expose an author-written public excerpt; readers without access see it followed by a membership prompt, or only the title and prompt when no excerpt exists, never an automatically clipped body excerpt.
- [ ] Email notifications contain an excerpt and link only; no email, including one sent to a paid subscriber, contains the gated post body or protected media.
- [x] Scheduled cancellation and renewal failure preserve access through the already-paid period; access ends after expiry unless a successful renewal extends it.
- [x] A confirmed successful full refund ends access; a pending or failed refund does not revoke access before the refund succeeds.
- [x] Public posts remain readable without a paid subscription.

## Tasks
- [x] Define tier-based entitlements, paid-period lifecycle, refund cutoff, and author-written public preview.
- [x] Integrate membership Products and publication access with verified payment lifecycle records.
- [x] Enforce authorization consistently in post reads, APIs, server-rendered responses, and any attached-media delivery paths.
- [x] Redact gated content and enforce membership checks without exposing protected content.
- [x] Add focused tests for authorized and unauthorized access, subscription state changes, and content/media leakage.
- [x] Document tier-based access rules and their relationship to free email subscriptions.
- [ ] Confirm paid-post email-delivery scope; implement and test excerpt-only email delivery if publication posts are sent by email.

## Notes
- Paid members need a ClassicForum account and an active, verified membership whose tier meets the content's required tier.
- Ticket 0037 covers free email delivery and subscriptions; email subscriptions must not bypass paid-post access.
- The shared tier ladder is used by membership Products and publication content. Ticket 0244 tracks applying higher tiers to selected content; higher membership tiers inherit lower-tier access.
- Gated publication content can be attached to posts, links, galleries, or recordings and can include an author-written public excerpt. Access checks use existing membership and refund records across detail reads, feeds, pins, search, comments, and attached images or audio.
- Gated content responses include `Content.access` with the required tier and optional public excerpt. Unauthorized responses redact type-specific bodies, protected attachments, comments, and reply linkage while preserving public discovery metadata such as title, author, tags, topics, votes/score, moderation/edit state, and visits. The post UI uses the client profile's single active membership tier only to present its prompt; server-side checks remain authoritative.
- No publication-post email delivery path currently exists. Any future email delivery must contain only the public excerpt and a link; if no excerpt exists, it must not include a clipped portion of the paid body.
- Scheduled cancellation and renewal failure retain access through the paid-through date. A confirmed successful full refund revokes access; pending or failed refunds do not.
- Ticket 0245 tracks future publication-author compensation. Revenue attribution and payout handling are not defined by this access ticket.
- Membership Product pricing and billing intervals remain server-owned catalog settings.
- The `publications.enabled` setting gates new publication workflows only. Turning it off must not remove published content or revoke an existing membership's paid-period access, and it does not disable subscription sales.
- The current Stripe integration is test-mode only; this ticket does not authorize live payment processing.

## Relevant Files
- shared/types/index.ts
- shared/types/previews.ts
- server/assets/schema.surql
- server/utils/payments/SubscriptionManager.ts
- server/utils/repos/UserManager.ts
- server/utils/repos/PublicationAccessManager.ts
- server/utils/repos/PostManager.ts
- server/utils/repos/LinkManager.ts
- server/utils/repos/GalleryManager.ts
- server/utils/repos/RecordingManager.ts
- server/utils/feedPagination.ts
- server/api/membership/tiers.get.ts
- server/api/post/[id]/index.ts
- server/api/link/[id].ts
- server/api/gallery/[id]/index.ts
- server/api/recording/[id]/index.ts
- server/api/feed/search.ts
- server/api/feed/pinned.ts
- server/api/image/[id]/index.ts
- server/routes/cdn/image/[id]/index.ts
- server/routes/cdn/audio/[fileName]/index.ts
- app/pages/editor/post.vue
- app/pages/post/[id].vue
- app/utils/session.ts
- app/components/system/previews/PostPreview.vue
- tests/parallel/publication.server.test.ts

## Progress Log
- 2026-12-15: Centralized access redaction across supported content types and media; focused publication server tests pass (12/12). Typecheck still reports existing diagnostics in UserManager.client.vue, data.ts, and media.ts; email-delivery scope remains unresolved.
- 2026-12-15: Focused publication tests pass (11/11); typecheck still reports diagnostics in UserManager.client.vue and data.ts. Email-delivery scope remains unresolved.
- 2026-12-15: Implemented tier-gated post access, redaction, image/comment protection, and API/architecture documentation; focused validation pending.
- 2026-12-15: Implemented the shared tier catalog and membership Product tier selection as groundwork; publication access remains unimplemented.
- 2026-12-15: Set shared membership/content tiers, author-written previews, paid-period and refund cutoffs, and deferred higher-tier content enforcement.
- 2026-12-14: Ticket created.
