# Ticket 0218: Diagnose and Recover Missed Stripe Payment Events

## Status
- State: `In Progress`
- Priority: `High`
- Next: `Obtain v2 delivery-attempt evidence for the confirmed Dec 7 event cluster from available Stripe CLI or forwarding logs; do not replay without explicit approval.`

## Goal
Help developers diagnose a Stripe payment that is missing or incomplete locally, then recover it through Stripe's signature-verified event delivery. Direct provider reads may report discrepancies but must never become canonical payment or membership state.

## Requirements
- [x] A developer-only endpoint reads one stored Checkout and its current Stripe Checkout Session without exposing account-wide provider data.
- [x] Session ID, local Checkout ID, mode, amount, and currency are compared before suggesting signed event redelivery.
- [x] The diagnostic performs no writes and never fulfills purchases, grants membership benefits, or releases reservations.
- [x] Canonical payment and membership state continues to change only through signature-verified provider events and remains idempotent on redelivery.
- [x] Focused tests cover authorization, provider correlation, the read-only response, and signed event redelivery through the existing webhook path.

## Tasks
- [x] Add a developer-authorized, read-only status endpoint for a known local Checkout ID.
- [x] Document how to resend the original signed event after fixing a webhook processing failure.
- [x] Identify the recorded SurrealQL parser error as a Developer Database query request, not a payment-resume or webhook request.
- [ ] Obtain the original failed Stripe event ID and delivery error; reproduce the webhook failure and verify an idempotent signed retry in a confirmed sandbox.
- [x] Add focused server tests for authorization, correlation checks, unchanged canonical state during diagnostic reads, and signed event replay through the webhook route.

## Notes
- Ticket 0219 tracks cross-workflow payment finalization and depends on this ticket to establish the missed event's delivery and recovery outcome.
- Ticket 0195 remains a separate, deferred read-only operational snapshot and must not be broadened into canonical purchase or entitlement recovery.
- Ticket 0198 defines the canonical membership lifecycle and idempotent invoice benefits.
- Retrieving current Stripe resources is not equivalent to processing Stripe's signature-verified event and must not be used to grant tokens or membership benefits.
- The diagnostic endpoint is intentionally scoped to one stored Checkout; it is not an account-wide transaction history.
- Do not start another membership Checkout while the corresponding Stripe subscription is active.

## Relevant Files
- server/api/webhooks/stripe.post.ts
- server/utils/payments/PaymentService.ts
- server/utils/payments/StripePaymentProvider.ts
- server/utils/payments/SubscriptionManager.ts
- shared/types/payments.ts
- docs/API.md
- docs/Hosting.md
- tests/unit/payments.unit.test.ts
- tests/parallel/stripe-checkout-diagnostic.server.test.ts
- tests/parallel/stripe.server.test.ts

## Progress Log
- 2026-12-11: Read-only Stripe CLI v2 queries found the Dec 7 02:47 UTC event cluster confirmed by the user as the lost payment: `invoice.paid` at 02:47:36.433Z (`evt_test_65VtFv7yXAxcxnoCYKA16VsluZIUA8NCBPnDRYhxK1w4FU`), `customer.subscription.created` at 02:47:36.709Z (`evt_test_65VtFv7vTFAqylJxPRb16VsluZIUA8NCBPnDRYhxK1wPo8`), and `invoice_payment.paid` at 02:47:45.609Z (`evt_test_65VtFvFXkAvjLCJwnWA16VsluZIUA8NCBPnDRYhxK1w7ea`). The v1 CLI delivery-success query returned no failures in the hour, but the v2 event-list CLI has no delivery-status filter, so this does not establish the thin event's delivery outcome or HTTP error. A CLI resend dry-run previewed the retry request for the invoice event but was not submitted. The Developer Database parse error is not webhook-delivery evidence; no event was resent.
- 2026-12-11: Initial Stripe CLI v1 lookups did not find the app's v2 thin events, and the reported `resource_missing` result did not establish a sandbox mismatch. Subsequent v2 retrieval of an event ID recorded by the app confirmed the CLI and app share a test sandbox. No event was resent.
- 2026-12-11: The historical parser-error record was a `POST /api/developer/database/query`, not a purchase-resume or webhook request. Added a network-independent signed thin-event replay test that verifies webhook signature acceptance, duplicate acknowledgement, and a single persisted event. `yarn.cmd test --file stripe.server.test.ts` passed (51/51); `yarn.cmd typecheck` passed. No Stripe resources were accessed during that app-only validation; the original event still needs to be identified and validated in a confirmed sandbox.
- 2026-12-11: App-only validation on the supplied 2026.7.2 instance showed the new Basic monthly Checkout complete (5.00 CAD), membership active, and $5.00 invoice paid; the profile displayed Member. A disposable migration upgrade/replay preserved seeded records. The visible Developer error-log failures predated the completed Checkout. Wallet/stipend remains unverified, and Stripe access or signed event redelivery was not performed, so the original webhook failure remains unreproduced.
- 2026-12-11: Moved Stripe Checkout correlation checks into `StripePaymentProvider`; `PaymentService` now applies domain findings from the provider-neutral result. Typecheck passed; the focused payment unit suite still hits the unrelated ProductManager SQL assertion failure.
- 2026-12-10: Typecheck and the focused diagnostic server test passed. The focused payment unit suite still reports an unrelated existing ProductManager query-assertion failure.
- 2026-12-10: Implemented a read-only single-Checkout diagnostic and documented signed event redelivery; a disposable probe accepted the current invoice-receipt query, so the reported parser failure remains unreproduced.
- 2026-12-10: Resumed with a read-only provider diagnostic and signed webhook retry path; direct snapshots remain non-canonical.
- 2026-12-10: Initially marked direct reconciliation blocked because provider snapshots cannot preserve the signature-verified event contract.
- 2026-12-10: Ticket created.
