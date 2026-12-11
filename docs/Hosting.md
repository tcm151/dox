# Hosting

ClassicForum is self-hosted. This guide gives a rough starting size based on the measurements below.

## Choosing A Starting Size

Choose a plan based on expected peak concurrent activity, not registered accounts. For a new public community without traffic data, start with a 2-vCPU, 4-GB plan at ~$20–$24/month. Plan for ~160 concurrent sessions (~3,200 DAU / ~16,000 MAU under the assumptions below). Use the table to size up or down as expected activity changes.

## Measured Capacity

Tests used candidate `2026.6.8`, Node.js 24.18, embedded SurrealDB, and Ubuntu 24.04 under WSL2. The load generator ran on Windows. Each scripted session repeatedly read feeds and content and made periodic image uploads. It represents continuous browsing, not one registered account or an average user's activity. Each profile started with a set number of users, then increased by 20 sessions per vCPU in 60-second stages. Tests stopped after two consecutive read-p95 windows over 1 second, a failed request, or available memory falling below 10% of the configured allocation. CPU percentages show the app process's share of the logical CPU capacity available to WSL.

The table translates scripted sessions into rough audience estimates to help choose a starting plan. So each simulated user generates about 12 read requests per minute: 6 feed, 3 post, and 3 thread requests. It keeps requesting the same post and thread; selection is round-robin across accounts, not randomized per request. These are planning figures, not account limits or capacity guarantees. Audience estimates assume 5% of daily active users (DAU) are online concurrently at peak, and DAU is 20% of monthly active users (MAU).

| vCPUs | RAM | Test Result | Active Users | Approximate Audience (daily / monthly) |
| ---: | ---: | --- | ---: | ---: |
| 1 | 1 GB | Passed 240 (590-ms p95; ~72% CPU). A feed request timed out at 260; ~220 MB remained available. | ~80 | ~1,600 / ~8,000 |
| 2 | 4 GB | p95 was 874 ms at 520 (~82% CPU). It exceeded 1 second at 560 and 600 (up to ~96% CPU); ~2.5 GB remained available. | ~160 | ~3,200 / ~16,000 |
| 4 | 8 GB | p95 was 653 ms at 720 (~63% CPU). It exceeded 1 second at 800 and 880 (~77% CPU); ~7.0 GB remained available. | ~320 | ~6,400 / ~32,000 |
| 8 | 16 GB | Passed 1,280 (867-ms p95; ~77% CPU; ~15 GB available). A feed request failed at 1,440. | ~640 | ~12,800 / ~64,000 |

The highest stages below the 1-second p95 limit were 240, 520, 720, and 1,280 sessions at 1, 2, 4, and 8 vCPUs. The 8-vCPU result is ~160 sessions per vCPU, the lowest measured rate across the profiles. For initial planning, use half that rate: ~80 concurrent sessions per vCPU. This is an extrapolation from WSL tests, not a measured VPS limit. CPU models, shared-host contention, storage, and network performance vary. None of the runs reached its available-memory floor; minimum available memory was ~220 MB, ~2.5 GB, ~6.9 GB, and ~15 GB respectively.

## Example VPS Prices By CPU Count

These are example shared-CPU plans offered by some of the popular providers. Prices are base monthly prices in USD, last checked on 2026-12-01. Confirm current prices, regions, transfer limits, and terms before purchasing. The tests stopped on latency or request failures while available memory remained above the guardrail. Compare vCPU count before spending more on RAM. The 1-GB and 2-GB plans below have the same 1-vCPU capacity; the 4-GB plans have 2 vCPUs.

| vCPUs | Memory | Akamai / Linode | DigitalOcean Basic | Vultr Cloud Compute |
| ---: | ---: | --- | --- | --- |
| 1 | 1 GB | 25 GB SSD, $5 | 25 GB disk, $6 | 25 GB SSD, $5 |
| 1 | 2 GB | 50 GB SSD, $12 | 50 GB disk, $12 | 55 GB SSD, $10 |
| 2 | 4 GB | 80 GB SSD, $24 | 80 GB disk, $24 | 80 GB SSD, $20 |

## Operating Costs

The app and embedded SurrealDB can run on one Linux x64 server with Node.js 24. A remote SurrealDB service adds cost; its performance has not been measured, but would be the option to expand when running into compute limits. Use a reverse proxy for HTTPS and keep app and database ports private. Budget disk for content, media, and backups. The benchmark was designed to monitor performance, not storage requirements.

Back up the database, media, and `.env` off-host, and test a restore. The installer backup includes the database but not media or `.env`. See [Backup And Restore](Backups.md), the [Production Quickstart](Quickstart.md), and the [SurrealDB guide](SurrealDB.md).

## Stripe Checkout For Self-Hosted Communities

Each self-hosted community connects its own Stripe account and remains the merchant of record, receiving its payouts and paying Stripe's processing fees. Self-hosted use has no fee paid to ClassicForum.

The current Stripe integration is test-mode only. It accepts a test-mode secret key (`sk_test_...`) and rejects live-mode keys and events; do not use it to collect real payments.

Set `NUXT_PUBLIC_BASE_URL` to the community's public HTTPS origin. `NUXT_PAYMENTS_PROVIDER` selects the payment provider; it defaults to `stripe`, currently the only supported provider. On first startup, ClassicForum stores this selection in an internal application setting. Later startups reject a different provider; provider switching has no supported migration path. Set `NUXT_PAYMENTS_CURRENCY` to a Stripe-supported three-letter currency code that uses two decimal places; it defaults to `cad`. This deployment-wide currency applies to every product and is snapshotted onto each new Checkout. Existing checkouts retain their recorded currency. Product prices use minor units, so review prices before changing the currency.

Set the following server-only values in the deployment environment or a secret manager:

```text
NUXT_STRIPE_SECRET_KEY=<community Stripe test-mode secret key>
NUXT_STRIPE_WEBHOOK_SECRET=<signing secret for this deployment's webhook endpoint>
```

Keep both values private, separate from browser-visible `NUXT_PUBLIC_*` settings, and unique to the community's Stripe account and endpoint. Do not commit them to source control or store them in application settings. The names are also listed in [the environment example](.env.example). Restart the app after changing environment values.

Configure Stripe to send thin event notifications to `https://<community-domain>/api/webhooks/stripe`. For the current token checkout flow, enable the Checkout Session lifecycle events: `v1.checkout.session.completed`, `v1.checkout.session.expired`, `v1.checkout.session.async_payment_succeeded`, and `v1.checkout.session.async_payment_failed`. Use the endpoint's signing secret as `NUXT_STRIPE_WEBHOOK_SECRET`; it is different from the API secret key. The app verifies the raw request body and signature, then checks the current Stripe Checkout Session before marking a purchase paid. A browser success redirect alone does not complete a purchase.

### Diagnose And Retry Missed Webhook Events

Developers can read a single stored Checkout's local state and current Stripe Checkout Session at `GET /api/admin/payments/checkouts/:id/status`. This diagnostic is read-only and reports whether the provider Session matches the local Checkout; it does not change purchase, invoice, or membership state.

If the matching Stripe Session is complete and paid but local state is incomplete, use the Stripe Dashboard in test mode to resend the failed event to the configured webhook endpoint. Stripe's resend is delivered as a signed webhook and follows the normal signature-verification and idempotent processing path. Do not construct synthetic payment events or change local payment records manually. If delivery still fails, retain the Stripe event ID, event type, delivery response, and application error for diagnosis.

### Refunds, Reversals, And Disputes

The policies below are approved. Ticket 0200 provides member Checkout and invoice refunds, membership cancellation controls, and an admin-only recovery view for unresolved local operations. Sandbox validation with test values and Billing test clocks remains outstanding. See the [API contract](API.md#application-initiated-refunds-and-cancellations). Provider-originated reversal processing and admin review for uncorrelated reversals and disputes are implemented under Ticket 0198.

- A member or admin may request a full voluntary refund within 48 hours of a one-time token purchase or a successful membership invoice, including renewals. For memberships, only the newest invoice by billing period on an active membership without an existing cancellation may be refunded. The owner's total wallet balance must cover the full token amount credited by that payment. If it does, debit the full amount once and issue the refund; otherwise deny the refund without a provider request or wallet change.
- A successful application-initiated membership-invoice refund immediately cancels the associated subscription. Pending or `requires_action` refunds keep the membership active until success is confirmed; failed, canceled, or unverified refunds do not cancel it.
- A member-requested membership cancellation schedules the end of the paid period, retains benefits through expiry, and does not issue a refund or debit tokens. Members and admins can separately request an eligible full refund within 48 hours of a successful invoice when the wallet covers the credited tokens; the subscription cancels immediately only after the refund succeeds.
- Provider-originated reversals cover one-time token purchases and membership stipends. A verified full refund debits the full related token credit automatically only when the wallet can cover it; otherwise send it for admin review without creating a negative balance. Partial refunds and all provider disputes go to admin review without an automatic debit.
- An admin may apply only the full related token debit when the current wallet can cover it, or resolve the review with no debit. Partial debits are not allowed. Provider-reversal review does not change membership status or future stipend eligibility.
- Treat Stripe refunds as asynchronous. A Refund can be `pending`, `requires_action`, `succeeded`, `failed`, or `canceled`; only `succeeded` is a completed refund. Keep reserved tokens and immediate membership cancellation unresolved while a refund is pending or requires action. A definitive failure or cancellation restores reserved tokens once when the wallet cap permits; otherwise leave the operation in review. Stripe notes that insufficient balance can keep card refunds pending for up to 45 days.
- Persist the Refund ID, latest provider status, and available failure reason with the local operation. Use an operation-scoped idempotency key and the same request parameters for retries within Stripe API v1's retention window. Stripe can prune keys after they are at least 24 hours old, so after that window the next refund operation retrieves the stored Refund ID or searches operation metadata without creating a replacement. An unknown timeout, missing match, or unverifiable resource remains held for review; a timeout or server error is not proof of failure.
- The admin-only Payment Recovery tab lists unresolved local refund and cancellation operations. Administrators must manually verify provider state before recording a result; the page never contacts Stripe. "No action" leaves the operation in review, and confirming refund success does not apply another wallet debit.
- Stripe recommends thin events and retrieving the latest related resource. Events can be duplicated and delivered out of order, so deduplicate delivery by event ID and make each refund, dispute, and local wallet effect idempotent by resource/operation identity; event timestamps are not an ordering guarantee. Stripe also recommends acknowledging webhooks quickly and processing asynchronously. This app currently processes webhooks inline; any future early acknowledgement must first durably persist the verified event for retryable processing.
- A dispute is not a refund. If a refund fails with `charge_for_pending_refund_disputed`, Stripe recommends handling the dispute rather than issuing another refund. Correlate disputes to any in-flight local refund using the stored Charge or PaymentIntent relationship, preserve the dispute as its own review workflow, and prevent a second token debit for the same payment.

See Stripe's [refund guide](https://docs.stripe.com/refunds), [Refund object](https://docs.stripe.com/api/refunds/object), [idempotency guidance](https://docs.stripe.com/api/idempotent_requests), [event delivery guidance](https://docs.stripe.com/events/how-events-work), [webhook best practices](https://docs.stripe.com/webhooks), and [Disputes API guide](https://docs.stripe.com/disputes/api).

For local testing, Stripe CLI can forward thin events to the local app. `yarn stripe:listen` uses `PORT` from the process environment or the root `.env` file, defaulting to Nuxt's port `3000` when unset:

```bash
yarn stripe:listen
```

Use the `whsec_...` value printed by Stripe CLI for the local `NUXT_STRIPE_WEBHOOK_SECRET`. Verify a test checkout and its signed webhook before enabling public checkout in Admin Settings. Invoice and subscription events do not grant token purchases; recurring membership processing is tracked separately.

### Membership Lifecycle Validation With Billing Test Clocks

Only run these checks with explicit authorization for a confirmed Stripe sandbox and an isolated test deployment. Use test-mode keys, the sandbox webhook endpoint, and test payment methods; never use live credentials or real payment details. Follow Stripe's [Billing testing guide](https://docs.stripe.com/billing/testing) for simulations and [test payment values](https://docs.stripe.com/testing).

For local acceptance checks, set `NUXT_PUBLIC_PAYMENT_TEST_CLOCK` in the root `.env` to the UTC time being simulated, for example:

```text
NUXT_PUBLIC_PAYMENT_TEST_CLOCK=2027-04-17T00:00:00.000Z
```

This development-only override controls app-side refund eligibility and membership-expiry decisions; it does not change host or database time, audit timestamps, or Stripe's clock. It is ignored in production. Remove it after testing.

Create a membership through the app, then open its subscription in the sandbox Dashboard and choose **Run simulation**. Advance simulated time to exercise the lifecycle, and allow signed webhook events to reach the configured endpoint. Check the app's membership history and purchase logs; a Checkout return or a synthetic event alone does not verify the full lifecycle.

- **Declined initial payment:** use Stripe's documented decline test value at Checkout. Confirm that no paid invoice or stipend is recorded.
- **Authentication-required payment:** use Stripe's documented 3D Secure test value and exercise both successful and unsuccessful authentication. Only a paid invoice may advance the effective membership period and grant a stipend.
- **Successful renewal:** advance the simulation through a renewal and confirm the paid invoice, effective period, and per-invoice stipend are recorded once.
- **Renewal failure:** configure a documented decline test value before advancing through renewal. Confirm the failed invoice grants no stipend and does not extend the paid period; the subscription becomes overdue only after its existing period expires without a successful renewal.
- **Cancellation:** cancel the subscription in the sandbox Dashboard, immediately or at period end, and verify the corresponding provider-confirmed lifecycle events. A scheduled cancellation remains active through the paid period. This checks provider lifecycle handling only; it does not validate Ticket 0200's application-initiated operations or their recovery paths.

Stripe's Dashboard simulation advances time in supported increments. **Finish simulation** deletes its associated sandbox objects; see the [Billing testing guide](https://docs.stripe.com/billing/testing) before starting or removing a simulation.

## Check Your Host

WSL only approximates a similar VPS in performance. Run the [hosting benchmark tool](../scripts/hosting-benchmark/) against an isolated deployment, with load generated from a separate machine. Keep the app version, database mode, test data, and workload consistent. Do not load-test production. Copy the [example profile](../scripts/hosting-benchmark/profile.example.json), adjust it for the target, then run `yarn benchmark:hosting --config .\profile.json`. The example stages and 400-MB memory floor match the 2-vCPU, 4-GB profile; adjust them for other hosts. Profile paths are relative to the profile file. Keep any sessions JSON file containing access tokens private.