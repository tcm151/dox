import { createError, isError } from "h3"
import Stripe from "stripe"
import { Validator } from "../../../shared/utils/Validator"
import type { Checkout, CheckoutMode, CheckoutSession, CheckoutSessionVerification, PaymentConfirmation, PaymentProvider, VerifiedPaymentResource } from "@@/shared/types/payments"

export class StripePaymentProvider implements PaymentProvider {
    readonly id = "stripe"
    private readonly stripe: Stripe

    constructor(
        secretKey: string,
        private readonly webhookSecret: string,
        private readonly publicBaseUrl: string = "",
    ) {
        if (!secretKey.startsWith("sk_test_")) {
            throw createError({
                statusCode: 503,
                statusMessage: "The Stripe prototype requires a test-mode secret key.",
            })
        }

        this.stripe = new Stripe(secretKey, { apiVersion: "2026-11-18.endive" })
    }

    async createCheckoutSession(checkout: Checkout): Promise<CheckoutSession> {
        const callbackBaseUrl = this.getCallbackBaseUrl()
        const lineItems = checkout.items.map(item => ({
            price_data: {
                currency: item.currency,
                product_data: { name: item.name },
                unit_amount: item.price,
                ...(item.subscription ? { recurring: { interval: item.subscription.interval } } : {}),
            },
            quantity: item.quantity,
        }))

        const session = await this.stripe.checkout.sessions.create({
            mode: checkout.mode,
            allowed_payment_method_types: ["card"],
            line_items: lineItems,
            success_url: `${callbackBaseUrl}/developer/payments?checkout=success&mode=${checkout.mode}&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${callbackBaseUrl}/developer/payments?checkout=cancelled&mode=${checkout.mode}`,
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

    async getCheckoutSession(sessionId: string): Promise<CheckoutSessionVerification> {
        const session = await this.stripe.checkout.sessions.retrieve(sessionId)

        const validator = new Validator("StripeCheckoutSession")
            .in(session.mode, "mode", ["payment", "subscription"])
            .in(session.status, "status", ["open", "complete", "expired"])
            .in(session.payment_status, "payment_status", ["paid", "unpaid", "no_payment_required"])
            .test(session.livemode, liveMode => liveMode === false, "must be a test-mode session", "livemode")

        try {
            validator.confirm()
        }
        catch (error) {
            if (isError(error) && error.statusCode === 400) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "Stripe returned invalid Checkout Session data.",
                    message: error.message,
                })
            }
            throw error
        }

        return {
            mode: session.mode as CheckoutMode,
            status: session.status as CheckoutSessionVerification["status"],
            paid: session.payment_status === "paid",
            ...(session.url ? { url: session.url } : {}),
        }
    }

    async confirmTransaction(rawBody: Uint8Array, signature: string): Promise<PaymentConfirmation> {
        if (!this.webhookSecret) {
            throw createError({
                statusCode: 503,
                statusMessage: "The Stripe webhook secret is not configured.",
            })
        }

        const body = Buffer.from(rawBody)
        let payload: unknown
        try {
            payload = JSON.parse(body.toString("utf8"))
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

        if (!payload || typeof payload !== "object" || !("object" in payload) || payload.object !== "v2.core.event") {
            throw createError({
                statusCode: 400,
                statusMessage: "Expected a Stripe thin event notification.",
            })
        }

        let event: ReturnType<Stripe["parseEventNotification"]>
        try {
            event = this.stripe.parseEventNotification(body, signature, this.webhookSecret)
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

        if (event.livemode) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned a live-mode event.",
            })
        }

        const relatedObject = "related_object" in event ? event.related_object : undefined
        const related = relatedObject && "id" in relatedObject && typeof relatedObject.id === "string"
            ? { id: relatedObject.id, type: relatedObject.type }
            : undefined

        const resource = await this.getVerifiedPaymentResource(event)
        let providerCheckoutId: string | undefined
        if (related?.type === "checkout.session") {
            providerCheckoutId = related.id
        }

        let checkoutStatus: PaymentConfirmation["checkoutStatus"]
        if (resource?.type === "checkout_session") {
            if (resource.status === "expired") {
                checkoutStatus = "expired"
            }
            else if (resource.status === "complete" && resource.paid) {
                checkoutStatus = "complete"
            }
        }

        return {
            event: {
                id: event.id,
                type: event.type,
                time: event.created,
            },
            ...(related ? { related } : {}),
            ...(resource ? { resource } : {}),
            ...(providerCheckoutId ? { providerCheckoutId } : {}),
            ...(checkoutStatus ? { checkoutStatus } : {}),
        }
    }

    private async getVerifiedPaymentResource(event: ReturnType<Stripe["parseEventNotification"]>): Promise<VerifiedPaymentResource | undefined> {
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
                return {
                    type: "checkout_session",
                    id: session.id,
                    mode: session.mode as CheckoutMode,
                    status: session.status as CheckoutSessionVerification["status"],
                    paid: session.payment_status === "paid",
                    amountTotal: session.amount_total,
                    currency: session.currency,
                    ...(customerId ? { customerId } : {}),
                    ...(subscriptionId ? { subscriptionId } : {}),
                }
            }
            case "v1.invoice.paid":
            case "v1.invoice.payment_failed":
            case "v1.invoice.payment_action_required": {
                const invoice = await event.fetchRelatedObject()
                if (invoice.livemode) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a live-mode Invoice.",
                    })
                }

                const customerId = StripePaymentProvider.getStripeId(invoice.customer)
                const subscriptionId = invoice.parent?.subscription_details
                    ? StripePaymentProvider.getStripeId(invoice.parent.subscription_details.subscription)
                    : undefined
                return {
                    type: "invoice",
                    id: invoice.id,
                    status: invoice.status,
                    paid: invoice.status === "paid",
                    amountPaid: invoice.amount_paid,
                    currency: invoice.currency,
                    ...(customerId ? { customerId } : {}),
                    ...(subscriptionId ? { subscriptionId } : {}),
                    billingReason: invoice.billing_reason,
                }
            }
            case "v1.customer.subscription.created":
            case "v1.customer.subscription.updated":
            case "v1.customer.subscription.deleted": {
                const subscription = await event.fetchRelatedObject()
                const customerId = StripePaymentProvider.getStripeId(subscription.customer)
                const currentPeriodEnd = subscription.items.data.reduce<number | undefined>(
                    (latest, item) => latest === undefined || item.current_period_end > latest
                        ? item.current_period_end
                        : latest,
                    undefined,
                )
                if (subscription.livemode) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned a live-mode Subscription.",
                    })
                }

                return {
                    type: "subscription",
                    id: subscription.id,
                    status: subscription.status,
                    customerId: customerId!,
                    cancelAtPeriodEnd: subscription.cancel_at_period_end,
                    cancelAt: subscription.cancel_at,
                    canceledAt: subscription.canceled_at,
                    ...(currentPeriodEnd !== undefined ? { currentPeriodEnd } : {}),
                }
            }
            default:
                return undefined
        }
    }

    private static getStripeId(value: string | { id: string } | null): string | undefined {
        return typeof value === "string" ? value : value?.id
    }
}
