# Ticket 0218: Diagnose and Recover Missed Stripe Payment Events

## Status
- State: `Paused`
- Priority: `High`
- Next: `If a future TEST event is acknowledged with HTTP 2xx but matching local payment state is incomplete, reopen this investigation with a fresh dataset and capture the event and response before any replay.`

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
- Ticket 0219 tracks cross-workflow payment finalization; this incident was accepted as a non-blocking exception on 2026-12-11 and is tracked for reopening if a similar state gap recurs.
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
- 2026-12-11: User accepted the original unreproduced incident as a non-blocking exception for Ticket 0219. The tables have been wiped repeatedly and the issue has not recurred. All three historical TEST event deliveries were reported HTTP 200, but response bodies were unavailable. No event was resent; paused with a reopen-if-it-recurs follow-up.
- 2026-12-11: User-reported Stripe TEST Dashboard inspection showed all three cluster events delivered to the app's TEST endpoint with HTTP 200: `invoice.paid`, `invoice_payment.paid`, and the correctly identified `customer.subscription.created` event (Dec 7, 10:47 ATC); the destination is enabled for `customer.subscription.created`. The earlier `none` report was for an invalid event ID. The endpoint response bodies were not visible, so `duplicate` flags and local processing outcome remain unknown. No event was resent.
- 2026-12-11: User requested read-only Stripe CLI inspection. A TEST v2 event-list query scoped to `customer.subscription.created` and the subscription found event `evt_test_65VtFv7vTFAqylJxPRb16VsluZIUA8NCBPnDRYhxK1wPo8` at 02:47:36.709Z; the previously supplied ID was invalid. Retrieved v2 event records do not expose delivery-attempt details, and v1 retrieval returned `resource_missing`. No event was resent.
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
