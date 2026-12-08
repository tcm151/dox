# Ticket 0171: Research Canadian and Global Payment Processors

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Compare online processors for a Canadian merchant with one-time store sales and recurring payments, separating merchant eligibility from customer reach. Recommend an initial option and record the commercial and operational questions that must be resolved before integration.

## Requirements
- [x] Identify viable processors that onboard Canadian merchants and support payouts to Canadian accounts.
- [x] Distinguish merchant onboarding and payout availability from the countries, currencies, and payment methods supported for customers.
- [x] Compare public pricing, cross-border and currency-conversion costs, payment methods, payouts, refunds, disputes, recurring billing, API/webhook capabilities, and material account restrictions; record where public evidence is incomplete.
- [x] Record current primary-source links and access dates for provider-specific claims.
- [x] Recommend a viable Canada launch option and document its international coverage, limitations, and a practical path to broader availability.

## Tasks
- [x] Build a candidate list from current payment-processor documentation.
- [x] Compare Canadian onboarding, settlement, customer coverage, pricing, payment lifecycle support, and recurring billing capabilities.
- [x] Verify which findings apply to merchant location versus customer location, and identify any country-specific gaps.
- [x] Document a recommendation and unresolved business, operational, or compliance decisions for checkout planning.

## Notes
- This is processor research, not a provider selection, legal opinion, or integration. The confirmed model has two deployment options: free self-hosting, where each community installs, operates, and configures its own processor account, and an optional managed/hosted service with streamlined setup.
- Self-hosted use has no fee paid to ClassicForum. It does not eliminate costs from third-party hosting/infrastructure or payment processing; those costs are chosen and paid by the community.
- In both options, each community owns its processor account, is the merchant of record, and receives its payouts. Whether the managed service charges for hosting, setup, or payment facilitation—and how it is priced—remains open.
- Communities remain responsible for their processor fees, refunds, disputes, tax obligations, and account compliance. Any managed-service fee must be explicit and accounted for separately from the community's payment proceeds.
- Hosting location alone does not determine processor eligibility. The merchant's legal/business location, account, payout bank, currency, and the customer's location can each affect availability and fees.
- This research informs Ticket 0020, Ticket 0165, and Ticket 0170; it does not change their implementation scope.
- Provider details below were checked against linked official pages on 2026-12-04. Pricing and availability can change; obtain a quote and confirm account eligibility before committing.

## Findings

### Shortlist

| Provider | Canada and customer reach | One-time and recurring fit | Pricing and main tradeoff |
| --- | --- | --- | --- |
| Stripe | Canada is an available merchant country; customers can pay from around the world. Supports 135+ presentment currencies, subject to method and account-country restrictions. | Strongest developer fit: Payments, Checkout, Billing subscriptions, webhooks, refunds, and Canadian pre-authorized debit (PAD). | Domestic online cards: 2.9% + CA$0.30; international cards add 0.8%, currency conversion adds 2%, and pay-as-you-go Billing adds 0.7% of Billing volume. |
| Square | Canadian sellers can process payments; buyers may be anywhere, but charges use the seller's currency. | Subscriptions API and lifecycle webhooks; recurring subscriptions charge a card on file. The API does not support ACH/bank-account recurring charges. | Online: 2.8% + CA$0.30; add 1.5% for cards issued outside Canada. Subscription software has no monthly fee. |
| Moneris | Canadian online-payment products and Canadian business support are documented. Exact international card acceptance and settlement/payout details need confirmation for the proposed account. | Hosted Checkout advertises subscriptions and scheduled billing; a separate API is available for custom integrations. | Published Checkout card-not-present rate: 2.85% + CA$0.30; Interac Debit: CA$1.00 per successful transaction. International, account, and other fees need a quote. |

### Recommendation

Start with Stripe as the first integration candidate. For self-hosted use, the community installs and configures its own Stripe account and pays Stripe's processing fees directly; ClassicForum charges nothing. For a managed/hosted service, Stripe Connect can streamline linking each community-owned account through Stripe-hosted onboarding while keeping the community as merchant of record. Direct charges place payments on the connected account; any application fee can be zero or explicitly set if the managed tier adopts transaction-based pricing.

Stripe's Canadian onboarding, hosted checkout, subscription lifecycle API and webhooks, refunds, and international card coverage are documented together. It also offers Canadian PAD for recurring debits, although PAD is limited to customers with Canadian bank accounts and can take up to five business days to confirm. For launch, price in CAD and initially accept cards. The community account owner pays the processor fees, including international-card and currency-conversion costs; Stripe Billing's 0.7% pay-as-you-go fee is additional.

For managed-host revenue, compare a predictable hosting/service subscription or one-time setup fee with a Connect application fee on transactions. A flat service charge is separate from the community's payment flow; a Connect application fee is deducted from the connected account's payment. Do not select rates until projected hosting/support costs, processor/Connect fees, taxes, and refund or dispute handling are understood. Stripe also says platforms may qualify for revenue share under its Stripe-handles-pricing model; treat that as uncertain supplementary income, not a dependable business model.

Square is a reasonable alternative for a Canada-only operator that values straightforward online pricing and Square's subscription product. Its API has application fees, but collecting them internationally requires an application Square account and card-processing approval in each seller country. Moneris is a credible Canadian alternative, particularly if its hosted checkout and Canadian support are preferred, but confirm international acceptance, API/webhook lifecycle coverage, settlement, and the full quote first.

### Provider details

#### Stripe

- [Availability](https://stripe.com/global) lists Canada as a supported merchant country and says merchants can sell to customers worldwide. This does not mean every payment method is available to every customer; method eligibility varies by merchant country, customer location, and currency.
- [Currency documentation](https://docs.stripe.com/currencies) says charges can be presented in 135+ currencies. If presentment and settlement currencies differ, conversion may apply. Canadian pricing lists 2.9% + CA$0.30 for domestic online cards, +0.8% for international cards, and +2% when conversion is required.
- [Billing pricing](https://stripe.com/en-ca/billing/pricing) lists pay-as-you-go Billing at 0.7% of Billing volume, separately from payment processing. It also says subscription-based monthly plans are not available to customers located in Quebec; the pay-as-you-go plan is the practical option to assess there.
- [Subscriptions](https://docs.stripe.com/billing/subscriptions/overview) manage billing states and renewals through the API and webhook events. [Canadian PAD](https://docs.stripe.com/payments/acss-debit) is reusable and supports recurring payments, but is available only to customers in Canada, requires a mandate, and final confirmation can take up to five business days. Its listed pricing is 1% + CA$0.40, capped at CA$5, with separate verification, failure, and dispute charges.
- [Refund documentation](https://docs.stripe.com/refunds) supports full and partial refunds; processing fees from the original transaction are not returned. Canadian card dispute fees are listed as CA$15 received and CA$15 to counter manually (returned if won).
- [Connect pricing](https://stripe.com/en-ca/connect/pricing) lists two models. With Stripe setting and collecting processing fees from connected businesses, the platform is listed as having no fees and may qualify for revenue share. With the platform setting pricing, the platform is responsible for Stripe processing fees; the page lists CA$2 per monthly active account and 0.25% + CA$0.25 per payout, while allowing the platform to collect fees from businesses. Verify the complete applicable fee schedule before choosing either model.
- [Stripe-hosted onboarding](https://docs.stripe.com/connect/hosted-onboarding) can streamline connected-account setup for the managed/hosted option. [Direct charges](https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=stripe-hosted) place the charge and balance on the connected account; an application fee is optional. This supports community-owned payment proceeds while allowing a separately disclosed managed-tier fee if selected.

#### Square

- [International development documentation](https://developer.squareup.com/docs/international-development) lists Canada among supported seller-processing countries. It says supported-country sellers can accept accepted cards from buyers anywhere; payment is processed in the seller's currency. Canadian transactions with cards issued outside Canada incur an additional 1.5% international transaction fee.
- [Canadian fees](https://squareup.com/ca/en/payments/our-fees) list 2.8% + CA$0.30 for online/eCommerce API payments. [Square Subscriptions](https://squareup.com/ca/en/subscriptions) lists no monthly subscription-product fee and a 2.8% + CA$0.30 processing rate.
- The [Subscriptions API](https://developer.squareup.com/docs/subscriptions/overview) supports recurring plans and webhooks. Its documented limitations include no ACH because bank-account sources cannot be stored and charged later. [Square webhooks](https://developer.squareup.com/docs/webhooks/overview) may be retried and can arrive out of order; event IDs should be used for duplicate handling. [Refunds API](https://developer.squareup.com/docs/refunds-api/overview) can refund completed payments.
- For a managed/hosted option, Square application fees are possible, but the [international development guide](https://developer.squareup.com/docs/international-development) says collecting them requires a Square account and card-processing approval in each seller country. This is a material scaling and cost consideration.

#### Moneris

- [Online payments](https://www.moneris.com/en/solutions/online-payments) documents Canadian online merchants, a hosted Checkout, and a modern API built to the OpenAPI specification. It lists cards, debit, gift cards, digital wallets, Konek, and (depending on setup) multi-currency pricing.
- [Moneris Checkout](https://www.moneris.com/en/solutions/ecommerce/moneris-checkout) advertises subscriptions and scheduled billing, fraud tools, and a hosted payment page. Its public rate is 2.85% + CA$0.30 for card-not-present credit-card transactions and CA$1.00 for successful Interac Debit transactions.
- The public pages reviewed do not establish the proposed account's international card surcharge, payout currencies/cadence, refund/dispute fees, recurring-billing API details, or webhook coverage. Confirm these with Moneris and its [developer portal](https://developer.moneris.com/) before treating it as the integration choice.

### Decisions and follow-up checks before implementation

- Preserve the self-hosted option with no fee paid to ClassicForum: each community installs and operates the software, configures its own provider account, and receives payouts directly. Clearly distinguish this from external hosting/infrastructure and processor transaction charges, which may still apply.
- Decide whether the managed/hosted service is paid, and whether it uses a flat hosting/setup charge, a Connect application fee, or both. Publish pricing and clarify that provider processing fees remain separate.
- Select the provider and secure per-community account setup for both self-hosted and managed/hosted deployments; evaluate Connect onboarding for the managed option.
- Ask shortlisted providers for written confirmation of account eligibility, payout currency/timing, international-card acceptance and fees, refund/dispute costs, recurring billing controls, webhook signatures/retries, and account restrictions for community funding.
- Compare managed-service revenue against hosting/support costs and provider/Connect fees at expected account count, order value, and subscription volume, including failed PAD charges, conversion, refunds, and chargebacks.
- Confirm sales-tax/VAT collection and remittance responsibilities, prohibited-business rules, PCI scope, cancellation terms, and customer-support ownership before accepting payments.
- Revisit Helcim or PayPal if vendor quotes, wallet demand, or account requirements justify a deeper comparison; this research does not establish their current integration fit or total Canadian costs.

## Relevant Files
- docs/tickets/completed/0020-store-checkout.md
- docs/tickets/0165-recurring-community-memberships.md
- docs/tickets/completed/0170-store-purchase-and-reward-accounting.md
- docs/Roadmap.md

## Progress Log
- 2026-12-04: Documented free self-hosted and potentially paid managed/hosted options while retaining per-community merchant accounts and payouts.
- 2026-12-04: Completed source-backed comparison and recommendation; moved to completed.
- 2026-12-03: Ticket created.
