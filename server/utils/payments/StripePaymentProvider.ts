import Stripe from "stripe"
import { createError } from "h3"
import { Validator } from "../../../shared/utils/Validator"
import type {
    Checkout,
    CheckoutMode,
    PaymentAction,
    PaymentConfirmation,
    PaymentProvider,
    PaymentProviderConfig,
    PaymentResource,
    PaymentSession,
    SubscriptionInvoiceStatus,
    VerifiedPaymentSession,
} from "@@/shared/types/payments"

export class StripePaymentProvider implements PaymentProvider {
    readonly id = "stripe"
    private readonly stripe: Stripe
    private readonly webhookSecret: string
    private readonly publicBaseUrl: string

    constructor(config: PaymentProviderConfig) {
        this.webhookSecret = config.stripe.webhookSecret
        this.publicBaseUrl = config.public.baseUrl

        if (!config.stripe.secretKey.startsWith("sk_test_")) {
            throw createError({
                statusCode: 503,
                statusMessage: "The Stripe prototype requires a test-mode secret key.",
            })
        }

        this.stripe = new Stripe(config.stripe.secretKey, { apiVersion: "2026-11-18.endive" })
    }

    async startPayment(checkout: Checkout): Promise<PaymentSession> {
        const callbackBaseUrl = this.getCallbackBaseUrl()
        const lineItems = checkout.items.map((item) => {
            const priceData = {
                currency: checkout.currency,
                product_data: { name: item.name },
                unit_amount: item.price,
            }

            if (checkout.mode === "subscription") {
                if (!item.subscription) {
                    throw createError({
                        statusCode: 500,
                        statusMessage: "Subscription checkout item is missing its billing interval.",
                    })
                }
                return {
                    price_data: { ...priceData, recurring: { interval: item.subscription.interval } },
                    quantity: item.quantity,
                }
            }

            if (item.subscription) {
                throw createError({
                    statusCode: 500,
                    statusMessage: "Payment checkout cannot contain recurring items.",
                })
            }
            return { price_data: priceData, quantity: item.quantity }
        })
        const isStoreCheckout = checkout.items.some(item => item.product)
        const returnPath = isStoreCheckout ? "/store/purchases" : "/store"

        const session = await this.stripe.checkout.sessions.create({
            mode: checkout.mode,
            allowed_payment_method_types: ["card"],
            client_reference_id: checkout.id,
            line_items: lineItems,
            subscription_data: checkout.mode === "subscription"
                ? { metadata: { checkout_id: checkout.id } }
                : undefined,
            success_url: `${callbackBaseUrl}${returnPath}?checkout=success&mode=${checkout.mode}&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${callbackBaseUrl}${returnPath}?checkout=cancelled&mode=${checkout.mode}`,
        }, { idempotencyKey: checkout.id })

        if (!session.url) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe did not return a Checkout URL.",
            })
        }

        return { id: session.id, url: session.url }
    }

    private getCallbackBaseUrl() {
        const callbackBaseUrl = this.publicBaseUrl.replace(/\/+$/, "")
        if (!callbackBaseUrl) {
            throw createError({
                statusCode: 503,
                statusMessage: "The public base URL is not configured for payment checkout.",
            })
        }
        return callbackBaseUrl
    }

    async getPaymentSession(sessionId: string): Promise<VerifiedPaymentSession> {
        const session = await this.stripe.checkout.sessions.retrieve(sessionId)

        const validator = new Validator("StripeCheckoutSession")
            .in(session.mode, "mode", ["payment", "subscription"])
            .in(session.status, "status", ["open", "complete", "expired"])
            .in(session.payment_status, "payment_status", ["paid", "unpaid", "no_payment_required"])
            .test(session.livemode, liveMode => liveMode === false, "must be a test-mode session", "livemode")

        if (!validator.isValid()) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned invalid Checkout Session data.",
                message: validator.errorMessage,
            })
        }

        return {
            mode: session.mode as CheckoutMode,
            status: session.status as VerifiedPaymentSession["status"],
            paid: session.payment_status === "paid",
            url: session.url ?? undefined,
        }
    }

    async confirmPayment(rawBody: Uint8Array, signature: string): Promise<PaymentConfirmation> {
        if (!this.webhookSecret) {
            throw createError({
                statusCode: 503,
                statusMessage: "The Stripe webhook secret is not configured.",
            })
        }

        const body = Buffer.from(rawBody)
        StripePaymentProvider.parseWebhookPayload(body)
        const event = this.parseEventNotification(body, signature)

        if (event.livemode) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned a live-mode event.",
            })
        }

        const action = StripePaymentProvider.getPaymentAction(event)
        const relatedObject = "related_object" in event ? event.related_object : undefined
        const related = relatedObject && "id" in relatedObject && typeof relatedObject.id === "string"
            ? { id: relatedObject.id, type: relatedObject.type }
            : undefined
        const resource = await this.getVerifiedPaymentResource(event)

        let providerSessionId: string | undefined
        if (related?.type === "checkout.session") {
            providerSessionId = related.id
        }

        let status: PaymentConfirmation["status"]
        if (resource?.type === "checkout_session") {
            if (resource.status === "expired") {
                status = "expired"
            }
            else if (resource.status === "complete" && resource.paid) {
                status = "complete"
            }
        }

        return {
            event: {
                id: event.id,
                type: event.type,
                time: event.created,
            },
            action,
            related,
            resource,
            providerSessionId,
            status,
        }
    }

    private parseEventNotification(body: Buffer, signature: string): ReturnType<Stripe["parseEventNotification"]> {
        try {
            return this.stripe.parseEventNotification(body, signature, this.webhookSecret)
        }
        catch (error) {
            if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
                throw createError({
                    statusCode: 400,
                    statusMessage: "Invalid Stripe webhook signature or body.",
                })
            }
            throw error
        }
    }

    private static parseWebhookPayload(body: Buffer): void {
        try {
            const payload = JSON.parse(body.toString("utf8"))
            if (!payload || typeof payload !== "object" || !("object" in payload) || payload.object !== "v2.core.event") {
                throw createError({
                    statusCode: 400,
                    statusMessage: "Expected a Stripe thin event notification.",
                })
            }
        }
        catch (error) {
            if (error instanceof SyntaxError) {
                throw createError({
                    statusCode: 400,
                    statusMessage: "Invalid Stripe webhook body.",
                })
            }
            throw error
        }
    }

    private static getStripeId(value: string | { id: string } | null): string | undefined {
        return typeof value === "string" ? value : value?.id
    }

    private static getPaymentAction(event: ReturnType<Stripe["parseEventNotification"]>): PaymentAction | undefined {
        switch (event.type) {
            case "v1.invoice.paid":
            case "v1.invoice_payment.paid":
            case "v1.invoice.payment_failed":
            case "v1.invoice.payment_action_required":
            case "v1.invoice.voided":
                return { type: "invoice.updated" }
            case "v1.customer.subscription.active":
            case "v1.customer.subscription.created":
            case "v1.customer.subscription.updated":
            case "v1.customer.subscription.cancel_at_changed":
                return { type: "subscription.changed" }
            case "v1.customer.subscription.deleted": {
                const validator = new Validator("StripeSubscriptionEvent")
                    .test(event.created, time => typeof time === "string" && !Number.isNaN(Date.parse(time)), "must be a valid event time", "created")
                if (!validator.isValid()) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned an invalid subscription event time.",
                        message: validator.errorMessage,
                    })
                }
                return { type: "subscription.ended", occurredAt: new Date(event.created) }
            }
            default:
                return undefined
        }
    }

    private static getInvoiceStatus(eventType: string, invoice: Stripe.Invoice): SubscriptionInvoiceStatus {
        const paidAt = invoice.status_transitions.paid_at ?? undefined
        const validator = new Validator("StripeSubscriptionInvoice")
            .integer(invoice.total, "amount", { min: 0 })
            .regex(invoice.currency, /^[a-z]{3}$/, "currency")
            .in(invoice.status, "status", ["draft", "open", "paid", "uncollectible", "void"])
            .optional(paidAt, (v, timestamp) => {
                v.integer(timestamp, "paidAt", { min: 0, max: 8_640_000_000_000 })
            })

        if (!validator.isValid()) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned invalid subscription Invoice data.",
                message: validator.errorMessage,
            })
        }

        if (invoice.status === "paid") return "paid"
        if (invoice.status === "void" || eventType === "v1.invoice.voided") return "void"

        switch (eventType) {
            case "v1.invoice.paid":
                throw createError({
                    statusCode: 502,
                    statusMessage: "Stripe reported a paid Invoice that is not currently paid.",
                })
            case "v1.invoice.payment_failed":
                return "failed"
            case "v1.invoice.payment_action_required":
                return "pending"
            default:
                throw createError({
                    statusCode: 502,
                    statusMessage: "Stripe returned an unsupported subscription Invoice event.",
                })
        }
    }

    private static getInvoicePeriod(invoice: Stripe.Invoice, subscriptionId?: string): { start: number, end: number } {
        const subscriptionPeriods = subscriptionId
            ? invoice.lines.data
                .filter((line) => {
                    const lineSubscriptionId = line.parent?.subscription_item_details?.subscription
                        ?? line.parent?.invoice_item_details?.subscription
                        ?? StripePaymentProvider.getStripeId(line.subscription)
                    return lineSubscriptionId === subscriptionId && line.period.end > line.period.start
                })
                .map(line => line.period)
            : []
        const start = subscriptionPeriods.length
            ? Math.min(...subscriptionPeriods.map(period => period.start))
            : invoice.period_start
        const end = subscriptionPeriods.length
            ? Math.max(...subscriptionPeriods.map(period => period.end))
            : invoice.period_end
        const validator = new Validator("StripeSubscriptionInvoicePeriod")
            .integer(start, "periodStart", { min: 0, max: 8_640_000_000_000 })
            .integer(end, "periodEnd", { min: 0, max: 8_640_000_000_000 })

        if (subscriptionId) {
            validator.test(
                end,
                periodEnd => typeof start === "number" && typeof periodEnd === "number" && periodEnd > start,
                "must be later than periodStart",
                "periodEnd",
            )
        }

        if (!validator.isValid()) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned invalid subscription Invoice data.",
                message: validator.errorMessage,
            })
        }

        return { start, end }
    }

    private static getVerifiedInvoiceResource(eventType: string, invoice: Stripe.Invoice): PaymentResource {
        if (invoice.livemode) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned a live-mode Invoice.",
            })
        }

        const customerId = StripePaymentProvider.getStripeId(invoice.customer)
        const subscriptionDetails = invoice.parent?.subscription_details
        const subscriptionId = subscriptionDetails
            ? StripePaymentProvider.getStripeId(subscriptionDetails.subscription)
            : undefined
        const status = StripePaymentProvider.getInvoiceStatus(eventType, invoice)
        const period = StripePaymentProvider.getInvoicePeriod(invoice, subscriptionId)
        const paidAt = invoice.status_transitions.paid_at ?? undefined
        return {
            type: "invoice",
            id: invoice.id,
            status,
            amount: invoice.total,
            currency: invoice.currency,
            checkoutId: subscriptionDetails?.metadata?.checkout_id ?? undefined,
            customerId,
            subscriptionId,
            periodStart: new Date(period.start * 1_000),
            periodEnd: new Date(period.end * 1_000),
            paidAt: paidAt === undefined ? undefined : new Date(paidAt * 1_000),
        }
    }

    private async getVerifiedPaymentResource(event: ReturnType<Stripe["parseEventNotification"]>): Promise<PaymentResource | undefined> {
        switch (event.type) {
            case "v1.checkout.session.completed":
            case "v1.checkout.session.expired":
            case "v1.checkout.session.async_payment_succeeded":
            case "v1.checkout.session.async_payment_failed": {
                const session = await event.fetchRelatedObject()
                if (session.livemode) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a live-mode Checkout Session.",
                    })
                }

                const customerId = StripePaymentProvider.getStripeId(session.customer)
                const subscriptionId = StripePaymentProvider.getStripeId(session.subscription)
                if (session.mode === "subscription" && session.status === "complete" && session.payment_status === "paid" && !subscriptionId) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe did not return a subscription ID for the completed subscription Checkout.",
                    })
                }
                return {
                    type: "checkout_session",
                    id: session.id,
                    mode: session.mode as CheckoutMode,
                    status: session.status as VerifiedPaymentSession["status"],
                    paid: session.payment_status === "paid",
                    amountTotal: session.amount_total,
                    currency: session.currency,
                    checkoutId: session.client_reference_id ?? undefined,
                    customerId,
                    subscriptionId,
                }
            }
            case "v1.invoice_payment.paid": {
                const invoicePayment = await event.fetchRelatedObject()
                if (invoicePayment.livemode) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a live-mode InvoicePayment.",
                    })
                }

                if (invoicePayment.status !== "paid") return undefined

                const invoiceId = StripePaymentProvider.getStripeId(invoicePayment.invoice)
                if (!invoiceId) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned invalid InvoicePayment data.",
                    })
                }
                const invoice = await this.stripe.invoices.retrieve(invoiceId)
                if (invoice.livemode) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a live-mode Invoice.",
                    })
                }
                if (invoice.status !== "paid") return undefined
                return StripePaymentProvider.getVerifiedInvoiceResource("v1.invoice.paid", invoice)
            }
            case "v1.invoice.paid":
            case "v1.invoice.payment_failed":
            case "v1.invoice.payment_action_required":
            case "v1.invoice.voided": {
                const invoice = await event.fetchRelatedObject()
                return StripePaymentProvider.getVerifiedInvoiceResource(event.type, invoice)
            }
            case "v1.customer.subscription.active":
            case "v1.customer.subscription.created":
            case "v1.customer.subscription.updated":
            case "v1.customer.subscription.cancel_at_changed":
            case "v1.customer.subscription.deleted": {
                const subscription = await event.fetchRelatedObject()
                const customerId = StripePaymentProvider.getStripeId(subscription.customer)
                if (subscription.livemode) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a live-mode Subscription.",
                    })
                }

                const validator = new Validator("StripeSubscription")
                    .boolean(subscription.cancel_at_period_end, "cancelAtPeriodEnd")

                if (!validator.isValid()) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned invalid Subscription data.",
                        message: validator.errorMessage,
                    })
                }

                if (event.type === "v1.customer.subscription.deleted"
                    && subscription.status !== "canceled"
                    && subscription.status !== "incomplete_expired") {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a deleted Subscription without a terminal status.",
                    })
                }

                return {
                    type: "subscription",
                    id: subscription.id,
                    checkoutId: subscription.metadata?.checkout_id ?? undefined,
                    customerId,
                    cancelAtPeriodEnd: subscription.cancel_at_period_end,
                }
            }
            default:
                return undefined
        }
    }
}
