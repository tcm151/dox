# Ticket 0245: Compensate Publication Authors

## Status
- State: Deferred
- Priority: Medium
- Next: Define qualifying content, revenue attribution, payout funding, and payout execution.

## Dependencies
- [0240](../0240-support-single-and-multi-author-publications.md): Publication ownership and contributor authorship must exist first.
- [0241](../0241-gate-paid-posts-by-publication-membership.md): Publication paid-post subscriptions provide the initial paid-content revenue workflow.

## Goal
Let publication owners compensate authors for content they write, with clear attribution and auditable payout records.

## Requirements
- [ ] The compensation policy defines eligible authors and content, how earnings are attributed, and how amounts are calculated.
- [ ] Only an authorized publication owner can review, approve, or initiate compensation for that publication's authors.
- [ ] Each compensation record identifies the publication, author, qualifying content or revenue source, amount, currency, status, and relevant timestamps.
- [ ] Payouts are traceable and idempotent; retries cannot pay the same compensation twice.
- [ ] Refunds, reversals, disputes, failed payouts, and account changes have documented reconciliation behavior before payouts are enabled.
- [ ] Authors and publication owners can review the appropriate earnings and payout history without exposing another publication's records.
- [ ] The payout method, provider responsibilities, fees, and operational limits are documented before any external payout integration is used.

## Tasks
- [ ] Decide how published content, subscriptions, and other eligible revenue contribute to author compensation.
- [ ] Define funding, payout timing, currency, allocation, fees, author eligibility, and owner approval rules.
- [ ] Choose a manual or provider-mediated payout method and document its operational and reconciliation requirements.
- [ ] Design auditable earnings and payout records with safe retry and reversal behavior.
- [ ] Implement publication-owner payout controls and author-visible history after the policy and payment method are approved.
- [ ] Add focused tests for attribution, authorization, available-balance limits, duplicate prevention, reversals, and failed payouts.
- [ ] Document the supported payout workflow and its limitations.

## Notes
- The desired outcome is for publication owners to compensate authors for their contributed content; the revenue split and payout mechanism remain undecided.
- This is separate from Ticket 0241's access entitlement and from the existing community token-stipend membership.
- Ticket 0194 covers managed-hosting Stripe Connect and is not, by itself, an approved author-payout integration.
- Do not enable live payments or external payouts until the payment model is separately approved and supported.

## Relevant Files
- shared/types/payments.ts
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/payments/
- server/utils/repos/PostManager.ts
- tests/unit/
- tests/parallel/

## Progress Log
- 2026-12-15: Ticket created.
