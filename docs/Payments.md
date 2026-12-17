# Payments

This guide covers Stripe setup, payment operations, and sandbox testing. The [API inventory](API.md#payment-webhooks) documents endpoint contracts; [Architecture](Architecture.md#contributor-working-model) describes component ownership.

## Support Scope

Self-hosted communities use their own Stripe account as merchant of record and pay Stripe's processing fees. ClassicForum charges no platform fee.

> **Test-mode only:** The current Stripe integration accepts test-mode keys and events only. It rejects live-mode keys and events; do not use it to collect real payments.

## Configure Stripe

### Environment And Currency

- Set `NUXT_PUBLIC_BASE_URL` to the community's public HTTPS origin. HTTP is accepted only for `localhost`, `127.0.0.1`, or `[::1]` development.
- `NUXT_PAYMENTS_PROVIDER` defaults to `stripe`, currently the only supported provider. The first startup records this selection; later startups reject a different provider. Provider switching has no supported migration.
- `NUXT_PAYMENTS_CURRENCY` defaults to `cad` and must be a Stripe-supported three-letter currency using two decimal places. It applies to all products and is saved on each new Checkout; existing Checkouts keep their currency. Prices use minor units, so review catalog prices before changing it.

### Server Secrets

Set these server-only values in the deployment environment or a secret manager:

```text
NUXT_STRIPE_SECRET_KEY=<community Stripe test-mode secret key>
NUXT_STRIPE_WEBHOOK_SECRET=<signing secret for this deployment's webhook endpoint>
```

Both credentials are required before an administrator can enable Checkout or the app can create a new token, membership, or retry Checkout Session. Use a test-mode API key beginning with `sk_test_` and the webhook endpoint's signing secret beginning with `whsec_`.

Keep both values private, separate from browser-visible `NUXT_PUBLIC_*` settings, and unique to the community's Stripe account and endpoint. Do not commit or store them in application settings. Restart the app after changing them. The names are also listed in the [environment example](.env.example).

The readiness check validates the configured provider, key/secret prefixes, public URL, and currency format/precision locally; it does not contact Stripe or prove that the API key or currency is accepted or the signing secret matches the endpoint. Use a Stripe sandbox and verify a signed webhook before enabling Checkout for site users. Live-mode keys and events remain unsupported.

### Webhook Events

Configure Stripe to send thin events to `https://<community-domain>/api/webhooks/stripe`. Enable the event types for the workflows in use:

- **One-time token checkouts:** `v1.checkout.session.completed`, `v1.checkout.session.expired`, `v1.checkout.session.async_payment_succeeded`, and `v1.checkout.session.async_payment_failed`.
- **Recurring memberships:** `v1.invoice.paid`, `v1.invoice_payment.paid`, `v1.invoice.payment_failed`, `v1.invoice.payment_action_required`, `v1.invoice.voided`, `v1.customer.subscription.active`, `v1.customer.subscription.created`, `v1.customer.subscription.updated`, `v1.customer.subscription.cancel_at_changed`, and `v1.customer.subscription.deleted`.
- **Provider refunds and disputes:** `v1.refund.created`, `v1.refund.updated`, `v1.refund.failed`, `v1.charge.refund.updated`, `v1.charge.refunded`, `v1.charge.dispute.created`, `v1.charge.dispute.updated`, `v1.charge.dispute.closed`, `v1.charge.dispute.funds_withdrawn`, and `v1.charge.dispute.funds_reinstated`.

Use the endpoint's signing secret for `NUXT_STRIPE_WEBHOOK_SECRET`; it differs from the API secret. The app verifies the raw request body and signature, then checks the current Stripe resource before applying its state. A browser success redirect alone does not complete a purchase.

## Diagnose Missed Webhooks

Developers can use `GET /api/admin/payments/checkouts/:id/status` to compare a local Checkout with its current Stripe Session. The diagnostic is read-only.

If the matching Session is complete and paid but local state is incomplete, resend the original event from the Stripe Dashboard in test mode. Do not create synthetic events or edit payment records manually. If delivery still fails, record the event ID and type, delivery response, and application error. See the [API contract](API.md#stored-checkout-diagnostics).

## Refunds, Reversals, And Disputes

### Validation Scope

> Isolated test-mode checks covered a token purchase, paid membership and stipend, voluntary invoice refund, and cancellation. Automated tests cover provider-originated refunds and disputes, but no separate sandbox run for those adjustments is recorded. This is not live-payment validation.

### Member-Requested Refunds And Cancellations

- Members and admins may request a full refund within 48 hours of a token purchase or successful membership invoice. Membership refunds apply only to the newest billing-period invoice on an active membership without an existing cancellation. The owner's wallet must cover all tokens credited by the payment; otherwise, no refund request or wallet change occurs.
- A successful membership-invoice refund cancels the subscription. Pending or `requires_action` refunds leave it active until success; failed, canceled, or unverified refunds do not cancel it. Member-requested cancellation instead schedules period-end, retains benefits until then, and does not refund or debit tokens.

### Provider-Originated Adjustments

- A verified full provider refund debits the related token purchase or membership stipend only if the wallet covers the full amount; otherwise, it goes to admin review. Partial refunds and disputes also require review without automatic debit.
- Admins may apply the full debit when the wallet covers it or resolve without a debit. Partial debits are not allowed. Review does not change membership status or future stipend eligibility.

### Refund Status And Recovery

- Only `succeeded` completes a Stripe refund. `pending` and `requires_action` keep reserved tokens and immediate membership cancellation unresolved. A definitive failure or cancellation restores reserved tokens once if the wallet cap permits; otherwise, the operation stays in review. Insufficient Stripe balance can leave card refunds pending for up to 45 days.
- Persist the Refund ID, latest status, and failure reason. Retry with the same operation-scoped idempotency key and request parameters within Stripe's retention window. Stripe may prune keys after 24 hours; afterward, retrieve the stored Refund ID or search operation metadata instead of creating a replacement. Unknown or unverifiable outcomes stay in review.
- The admin-only Payment Review page lists unresolved refunds and cancellations. Admins must verify the provider outcome before recording it. "No action" leaves the operation in review. Confirming refund success does not issue another refund or debit the wallet again, but confirming a successful invoice refund can trigger a membership cancellation request.

### Webhook And Dispute Handling

- Stripe events may be duplicated or arrive out of order. Retrieve the latest resource and make effects idempotent by event and operation/resource identity. This app processes webhooks inline; any future early acknowledgement must first persist the verified event.
- A dispute is separate from a refund. Correlate it with any in-flight refund using the stored Charge or PaymentIntent, and prevent a second token debit for the same payment.

See Stripe's [refund guide](https://docs.stripe.com/refunds), [Refund object](https://docs.stripe.com/api/refunds/object), [idempotency guidance](https://docs.stripe.com/api/idempotent_requests), [event delivery guidance](https://docs.stripe.com/events/how-events-work), [webhook guidance](https://docs.stripe.com/webhooks), and [Disputes API guide](https://docs.stripe.com/disputes/api).

## Test Payments

### Local Webhook Testing

Stripe CLI 1.51.0 or newer can forward thin events to the local app. `yarn stripe:listen` uses `PORT` from the process environment or root `.env`, defaulting to Nuxt port `3000`:

```bash
yarn stripe:listen
```

Set the local `NUXT_STRIPE_WEBHOOK_SECRET` to the `whsec_...` value printed by Stripe CLI. Verify a test checkout and signed webhook before enabling Checkout for site users. Invoice and subscription events update memberships and per-invoice stipends; they do not fulfill one-time token purchases.

### Membership Lifecycle With Billing Test Clocks

Run these checks only with explicit authorization in an isolated deployment connected to a confirmed Stripe sandbox. Use test credentials and payment methods only; never use live credentials or real payment details. See Stripe's [Billing testing guide](https://docs.stripe.com/billing/testing) and [test payment values](https://docs.stripe.com/testing).

Stripe Billing test clocks simulate provider-side lifecycle events; they do not advance the ClassicForum application's server or database clock. Refund eligibility in the UI uses the browser clock, while the server validates refund requests and determines membership expiry using its own system clock. Validate app-side time decisions with automated tests rather than relying on a Stripe clock simulation alone.

Create a membership, then open its subscription in the sandbox Dashboard and choose **Run simulation**. Advance time and allow signed events to reach the endpoint. Verify the membership history and purchase logs; a Checkout return or synthetic event alone does not verify the lifecycle.

- **Declined payment:** use Stripe's documented decline test value. Confirm no paid invoice or stipend is recorded.
- **Authentication:** use a documented 3D Secure test value for both successful and unsuccessful authentication. Only a paid invoice advances the membership period and grants a stipend.
- **Renewal:** advance the simulation and confirm the paid invoice, period, and stipend are recorded once.
- **Renewal failure:** use a documented decline value. Confirm no stipend or period extension; the subscription becomes overdue only after the paid period expires without a successful renewal.
- **Cancellation:** cancel in the Dashboard and verify provider-confirmed events. A scheduled cancellation remains active through the paid period. This tests provider-originated handling; app-initiated refunds and cancellations are separate.

Stripe's Dashboard simulation advances time in supported increments. **Finish simulation** deletes its associated sandbox objects; see the [Billing testing guide](https://docs.stripe.com/billing/testing) before starting or removing a simulation.
