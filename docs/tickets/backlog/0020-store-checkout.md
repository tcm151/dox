# Ticket 0020: Checkout Flow Feature Flag Foundation

## Status
- State: Deferred
- Priority: Low
- Next: Define feature flag name and default disabled behavior

## Goal
Prepare store checkout architecture behind a feature flag as a safe foundation for functional store purchases and future paid memberships.

## Requirements
- [ ] Checkout routes/actions are gated by a server-backed feature flag.
- [ ] Disabled state hides or replaces purchase controls cleanly.
- [ ] No accidental checkout path is reachable when flag is off.

## Tasks
- [ ] Add feature flag to app settings/config.
- [ ] Gate store UI and relevant API endpoints.
- [ ] Add tests for enabled/disabled behavior.

## Notes
- This ticket establishes the checkout foundation; recurring billing and member entitlements are tracked separately in Ticket 0165.
- Membership work is a long-term goal and should follow functional checkout plus store/token accounting.

## Relevant Files
- app/pages/store.vue
- app/utils/settings.ts
- server/api/admin/settings/[id]/update.ts
- shared/types/index.ts

## Progress Log
- 2026-11-30: Clarified that recurring paid memberships are a later extension of the store and token foundation.
- 2026-04-13: Ticket created.
