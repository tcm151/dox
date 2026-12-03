# Ticket 0020: Checkout Flow Feature Flag Foundation

## Status
- State: Planned
- Priority: Low
- Next: Use the processor findings to define the checkout flag contract and disabled behavior

## Dependencies
- [0171](0171-research-canadian-global-payment-processors.md): Processor availability, capabilities, and constraints must be understood before defining the checkout foundation.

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
- This ticket establishes only the feature-gated checkout foundation; one-time purchase and reward accounting is tracked in Ticket 0170, and recurring membership entitlements are tracked in Ticket 0165.
- Membership work is a long-term goal and should follow functional checkout plus store/token accounting.

## Relevant Files
- app/pages/store.vue
- app/utils/settings.ts
- server/api/admin/settings/[id]/update.ts
- shared/types/index.ts

## Progress Log
- 2026-12-03: Added payment processor research as a prerequisite for checkout design.
- 2026-12-03: Clarified that this ticket provides the feature-gated foundation; functional purchase and reward accounting is tracked separately.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-30: Clarified that recurring paid memberships are a later extension of the store and token foundation.
- 2026-04-13: Ticket created.
