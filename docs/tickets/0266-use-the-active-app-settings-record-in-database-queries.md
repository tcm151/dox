# Ticket 0266: Use the Active App Settings Record in Database Queries

## Status
- State: In Progress
- Priority: Medium
- Next: Confirm the parallel membership stipend regression on the current branch after the sequential server phase is green.

## Goal
Use `appSettings:default` directly when a database query needs the app's active settings. Avoid fetching the settings record in application code just to pass its values back to the database.

## Requirements
- [ ] Queries that only need active settings inside SurrealQL read the relevant fields directly from `appSettings:default` where practical.
- [ ] Queries reuse settings values across rows rather than reading the settings record for each result.
- [ ] Existing authorization, feature gates, defaults, and error handling are preserved. Keep application-side settings reads where application logic or a response needs them.

## Tasks
- [x] Audit runtime queries for settings table scans, parameters that always identify the default record, and values fetched only to pass into another query.
- [x] Read the allowed slow-mode intervals directly inside the existing moderation transaction and cover a settings change in a server test.
- [x] Read the moderator request cap and approval/denial thresholds inside their existing transactions, including pending-request reconciliation.
- [x] Read invitation expiry inside the transactions that issue invitations and approve registration requests.
- [x] Replace the membership stipend settings projection with a direct record field read. Leave historical migrations unchanged.
- [ ] Verify in CI that changing active settings still takes effect and existing feature gates hold.

## Notes
- The fresh schema and migrations ensure `appSettings:default` exists. The new moderation and registration reads rely on that invariant.
- Ticket 0173 adds a separate Hot ranking setting; this ticket does not change how Hot ranking works.
- The Topics feed now reuses the settings returned by its feature gate; reading recency separately inside the ranking query would not remove a database round trip.
- Settings management still binds the requested record ID. Application-side settings reads used for validation, access checks, or responses stay in place.

## Relevant Files
- server/assets/schema.surql
- server/api/feed/topics.ts
- server/api/admin/settings/[id]/update.ts
- server/utils/payments/SubscriptionManager.ts
- server/utils/repos/SettingsManager.ts
- server/utils/repos/PublicationManager.ts
- server/utils/repos/ModerationManager.ts
- server/utils/repos/RegistrationManager.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/02-registration.server.test.ts
- tests/sequential/12-publishing.server.test.ts
- tests/sequential/16-moderation.server.test.ts
- tests/sequential/18-settings.server.test.ts

## Progress Log
- 2026-12-21: [Pipeline run 56](https://github.com/tcm151/dox/actions/runs/50525321872/job/155899561346) passed on `ad471ca8` with the active-settings moderation and registration cases and the disabled-token membership stipend case. [Pipeline run 60](https://github.com/tcm151/dox/actions/runs/50880372835/job/157050099956) did not reach the parallel membership tests after the later payment error-helper changes.
- 2026-12-18: Moved slow-mode intervals, moderator request limits, invite expiry, and stipend settings to the queries that use them. Added coverage for changed intervals, lowered approval thresholds, and invitation deadlines. Existing tests cover disabled token use. CI pending.
- 2026-12-18: Ticket created.
