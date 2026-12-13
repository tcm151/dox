# Ticket 0224: Membership Plan Switching and Renewal Changes

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Review the plan-change contract and tier entitlement requirements before implementation.`

## Goal
Allow members to change between configured membership tiers and billing intervals without creating duplicate subscriptions or applying unverified benefits. Apply changes immediately with prorations during the 48-hour refund window, and schedule later changes for the end of the current paid period.

## Requirements
- [ ] A member with an eligible active membership can select a currently published membership offer and interval from the server-owned product catalog; client input never authorizes a price, currency, tier, or provider resource ID.
- [ ] A plan change requested within 48 hours of the latest paid invoice takes effect immediately using a Stripe proration preview and an explicit confirmation of the resulting charge, credit, and billing date.
- [ ] Charge-bearing immediate changes do not become effective locally until Stripe confirms the resulting invoice is paid; use pending subscription updates where supported by the configured collection method and payment method.
- [ ] Proration credits from a plan change are not treated as cash refunds. A plan change and a voluntary full refund cannot both compensate the same invoice period.
- [ ] A plan change requested after the 48-hour window is scheduled for the end of the current paid period; the current membership and benefits remain effective until the transition is verified.
- [ ] Tier, interval, and future benefit state are updated only from verified provider resources or events and are idempotent across retries, duplicate deliveries, and out-of-order events.
- [ ] A plan change modifies the existing subscription item rather than creating a second concurrently billed item or subscription; current checkout reservation, cancellation, refund, and pending-change conflicts are handled explicitly.
- [ ] Only existing supported membership benefit behavior is applied. New benefit types or paid-content roles require separately defined scope.
- [ ] Automated tests use mocks and disposable databases; no live Stripe credentials or real payment operations are used.

## Tasks
- [ ] Define member eligibility, plan-change preview/confirmation, failed-payment, refund-conflict, and pending-cancellation behavior.
- [ ] Implement provider operations for immediate changes and period-end schedule transitions, preserving existing subscription settings and using stable idempotency.
- [ ] Persist and reconcile the configured plan terms and scheduled changes; follow the schema-first review gate if persisted schema changes are required.
- [ ] Add authorized member routes and manager workflows for requesting, inspecting, and resolving plan changes.
- [ ] Update membership history and Store controls to show the current plan, pending change, effective date, and verified outcome.
- [ ] Add focused provider, database, API, and browser coverage for interval changes, tier changes, proration success/failure, scheduled transitions, retries, and conflicts.
- [ ] Update the API inventory and Payments guide with the plan-change contract and operator guidance.

## Notes
- Ticket 0196 already provides the versioned membership product catalog and weekly, monthly, and yearly offer intervals. Reuse it rather than introducing a second tier or interval catalog.
- Ticket 0165 and Ticket 0198 define the current token-stipend benefit by paid invoice. New paid-content roles or benefit kinds are not implied by configurable tiers.
- Ticket 0200 owns voluntary refunds and membership cancellations. Keep those operations distinct from plan changes; do not combine a full invoice refund with a proration credit for the same unused period.
- Stripe recommends changing the existing subscription item when replacing a price. Changing billing intervals can reset the billing date and trigger immediate billing; subscription schedules support automatic tier changes at a phase boundary. Preserve all relevant current phase settings when updating a schedule.
- The Stripe integration remains test-mode-only under Tickets 0198 and 0223. Live-mode support is separate scope; Ticket 0225 covers provider-environment readiness.
- Official references: [Change a subscription price](https://docs.stripe.com/billing/subscriptions/change-price), [Prorations](https://docs.stripe.com/billing/subscriptions/prorations), [Pending updates](https://docs.stripe.com/billing/subscriptions/pending-updates), [Subscription schedules](https://docs.stripe.com/billing/subscriptions/subscription-schedules), and [Schedule a subscription change](https://docs.stripe.com/billing/subscriptions/subscription-schedules/use-cases#changing-subscriptions).

## Relevant Files
- app/components/lists/MembershipHistory.vue
- app/pages/store/offers.vue
- docs/API.md
- docs/Payments.md
- server/api/profile/membership/
- server/assets/schema.surql
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/SubscriptionManager.ts
- shared/types/payments.ts
- shared/types/requests.ts
- tests/parallel/stripe.server.test.ts
- tests/sequential/35-store-memberships.browser.test.ts

## Progress Log
- 2026-12-12: Ticket created. The user approved immediate prorated changes within the 48-hour window and period-end scheduling after it.
