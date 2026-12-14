# Ticket 0241: Gate Paid Posts by Publication Membership

## Status
- State: Planned
- Priority: Medium
- Next: Define paid-post previews and how subscription status controls access.

## Dependencies
- [0240](0240-support-single-and-multi-author-publications.md): Paid subscriptions and post access must be scoped to a publication.

## Goal
Let publications offer paid posts to readers with an account and an active paid subscription to that publication. Keep paid post content inaccessible to readers who do not have the required entitlement.

## Requirements
- [ ] A publication can designate a post as public or paid-only.
- [ ] Only the post's author, authorized publication managers, administrators, and accounts with an active paid subscription to that publication can access its full paid content.
- [ ] A paid subscription requires a ClassicForum account; an email-only free subscription does not grant paid access.
- [ ] Readers without access do not receive the full paid post body, attached media, or private metadata through server-rendered pages or APIs.
- [ ] Access follows the subscription's active period; expired or otherwise inactive subscriptions cannot access paid content.
- [ ] Public posts remain readable without a paid subscription.

## Tasks
- [ ] Define publication-scoped paid entitlements, the access lifecycle, and the safe public preview shown to readers without access.
- [ ] Integrate paid subscription purchase and management with the existing payment and membership workflows.
- [ ] Enforce authorization consistently in post reads, APIs, server-rendered responses, and any attached-media delivery paths.
- [ ] Add reader-facing paid-post and subscription states without exposing protected content.
- [ ] Add focused tests for authorized and unauthorized access, subscription state changes, and content/media leakage.
- [ ] Document paid-post access rules and their relationship to free email subscriptions.

## Notes
- Paid subscribers need a ClassicForum account and an active subscription to the relevant publication.
- Ticket 0037 covers free email delivery and subscriptions; email subscriptions must not bypass paid-post access.
- Prefer existing payment infrastructure and entitlement patterns over a separate billing flow.
- Preview length and the exact access cutoff for cancellation, refunds, and payment failures remain design decisions for implementation.

## Relevant Files
- shared/types/index.ts
- server/assets/schema.surql
- server/utils/repos/PostManager.ts
- server/api/post/[id]/index.ts
- app/pages/post/[id].vue
- server/utils/
- tests/parallel/

## Progress Log
- 2026-12-14: Ticket created.
