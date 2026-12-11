# Ticket 0020: Checkout Flow Feature Flag Foundation

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Prepare store checkout architecture behind a feature flag as a safe foundation for functional store purchases and future paid memberships.

## Requirements
- [x] A server-backed public-checkout flag is available and defaults off.
- [x] Disabled state hides or replaces public purchase controls cleanly.
- [x] Developer-only sandbox checkout remains available independently of the public-purchase flag.

## Tasks
- [x] Add the feature flag to app settings/config.
- [x] Hide public store offers while the feature flag is disabled.
- [x] Add tests for enabled/disabled behavior.

## Notes
- This ticket establishes the public checkout feature-flag setting and storefront behavior; server-side enforcement in public purchase routes belongs to Ticket 0170.
- One-time purchase and reward accounting is tracked in Ticket 0170, and recurring membership entitlements are tracked in Ticket 0165.
- Membership work is a long-term goal and should follow functional checkout plus store/token accounting.
- The setting is `payments.checkout.enabled`, defaults to `false`, and is managed through Admin Settings.
- Developer-only fixed-price sandbox checkout routes and UI are intentionally independent of this public-purchase flag; they do not fulfill purchases or credit tokens.
- No public purchase-session API route existed in this ticket's scope; Ticket 0170 must enforce the flag server-side when it adds one.

## Relevant Files
- app/pages/store.vue
- app/pages/admin/settings.vue
- app/utils/settings.ts
- server/api/admin/settings/[id]/update.ts
- server/utils/SettingsManager.ts
- server/assets/schema.surql
- server/assets/migrations/2026.8.0.surql
- shared/types/index.ts
- tests/parallel/admin-settings.browser.test.ts
- tests/parallel/store.browser.test.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/31-store-access.browser.test.ts

## Progress Log
- 2026-12-07: Completed the flag foundation and assigned server-side enforcement of future purchase routes to Ticket 0170.
- 2026-12-07: Added the default-off setting, Admin toggle, public storefront gate, and enabled/disabled tests. Developer-only sandbox checkout remains exempt; server-side public-route enforcement is pending the route implementation in Ticket 0170.
- 2026-12-06: Added Ticket 0223 as a prerequisite for the Stripe-backed checkout foundation.
- 2026-12-03: Added payment processor research as a prerequisite for checkout design.
- 2026-12-03: Clarified that this ticket provides the feature-gated foundation; functional purchase and reward accounting is tracked separately.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-30: Clarified that recurring paid memberships are a later extension of the store and token foundation.
- 2026-04-13: Ticket created.
