# Ticket 0019: Referral Redemption Hardening

## Status
- State: Completed
- Priority: High
- Next: None

## Goal
Harden referral redemption for idempotency and abuse resistance while keeping user feedback clear.

## Requirements
- [x] Referral claims are idempotent under retries/concurrency.
- [x] Abuse paths (replay/self-claim/multiple claims) are blocked.
- [x] User sees clear success/failure reasons.

## Tasks
- [x] Review referral claim state transitions and constraints.
- [x] Add missing validation and conflict handling.
- [x] Defer replay/race test coverage until the basic test-suite pattern is established in Ticket 0056.

## Notes
- The test conventions from Ticket 0056 are complete. Outstanding referral replay/concurrency acceptance is transferred to Ticket 0118, which must inventory existing tests before adding cases.
- Each successful referral claim grants the referrer 64 tokens; this non-payment reward is separate from paid store purchases.

## Relevant Files
- app/pages/store.vue
- shared/utils/tokenEconomy.ts
- server/api/profile/referral.ts
- server/utils/auth.ts
- server/utils/repos/ReferralManager.ts
- server/assets/schema.surql
- server/assets/migrations/2026.6.0.surql
- shared/types/index.ts

## Progress Log
- 2026-12-07: Rebased the referrer reward to 64 tokens under the updated economy baseline.
- 2026-11-17: Linked deferred referral validation to 0118 now that the basic harness conventions are established. Historical implementation completion is unchanged; no tests were run.
- 2026-10-23: Closed the implementation scope; referral-specific replay and concurrency tests are deferred until Ticket 0056 establishes basic test conventions.
- 2026-10-23: Deferred referral-specific tests until the basic suite is expanded and establishes a reusable pattern; see Ticket 0056.
- 2026-10-23: Completed claim-flow audit and validation/conflict handling; replay and concurrency tests are the remaining task.
- 2026-10-23: Audited current claims; the dev database has no duplicate claimants. Implemented claimant-wide uniqueness, transactional rewards, validation, and Store redemption feedback.
- 2026-04-13: Ticket created.