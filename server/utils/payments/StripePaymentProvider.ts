import Stripe from "stripe"
import { createError } from "h3"
import { Validator } from "../../../shared/utils/Validator"
import { PaymentOperationError } from "../../../shared/types/payments"
import type {
    Checkout,
    PaymentAction,
    PaymentCancellationRequest,
    PaymentCancellationResult,
    PaymentConfirmation,
    PaymentProvider,
    PaymentRefundRequest,
    PaymentRefundResult,
    PaymentResource,
    PaymentSession,
    ProviderCheckoutSnapshot,
    SubscriptionInvoice,
    VerifiedPaymentSession,
} from "@@/shared/types/payments"

interface StripePaymentProviderConfig {
    secretKey: string
    webhookSecret: string
    publicBaseUrl: string
}

export class StripePaymentProvider implements PaymentProvider {
    readonly id = "stripe"
    private static readonly idempotencyRetentionMs = 24 * 60 * 60 * 1_000
    private readonly stripe: Stripe
    private readonly webhookSecret: string
    private readonly publicBaseUrl: string

    static assertCheckoutReady(config: StripePaymentProviderConfig): void {
        StripePaymentProvider.assertTestModeSecretKey(config.secretKey)
        StripePaymentProvider.assertWebhookSecret(config.webhookSecret)
        StripePaymentProvider.normalizePublicBaseUrl(config.publicBaseUrl)
    }

    constructor(config: StripePaymentProviderConfig) {
        this.webhookSecret = config.webhookSecret
        this.publicBaseUrl = config.publicBaseUrl

        StripePaymentProvider.assertTestModeSecretKey(config.secretKey)

        this.stripe = new Stripe(config.secretKey, { apiVersion: "2026-11-18.endive" })
    }

    canRetryPaymentOperation(createdAt: string): boolean {
        const timestamp = Date.parse(createdAt)
        return Number.isFinite(timestamp)
            && Date.now() - timestamp < StripePaymentProvider.idempotencyRetentionMs
    }

    async startPayment(checkout: Checkout): Promise<PaymentSession> {
        StripePaymentProvider.assertWebhookSecret(this.webhookSecret)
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
        return StripePaymentProvider.normalizePublicBaseUrl(this.publicBaseUrl)
    }

    private static assertTestModeSecretKey(secretKey: string): void {
        if (!secretKey.startsWith("sk_test_") || secretKey.length <= "sk_test_".length || secretKey.trim() !== secretKey) {
            throw createError({
                statusCode: 503,
                statusMessage: "Configure a Stripe test-mode secret key before enabling Checkout.",
            })
        }
    }

    private static assertWebhookSecret(webhookSecret: string): void {
        if (!webhookSecret.startsWith("whsec_") || webhookSecret.length <= "whsec_".length || webhookSecret.trim() !== webhookSecret) {
            throw createError({
                statusCode: 503,
                statusMessage: "Configure the Stripe webhook signing secret before enabling Checkout.",
            })
        }
    }

    private static normalizePublicBaseUrl(publicBaseUrl: string): string {
        if (!publicBaseUrl.trim()) {
            throw createError({
                statusCode: 503,
                statusMessage: "The public base URL is not configured for payment checkout.",
            })
        }

        let url: URL
        try {
            url = new URL(publicBaseUrl)
        }
        catch (error) {
            if (!(error instanceof TypeError)) throw error
            throw createError({
                statusCode: 503,
                statusMessage: "Configure a valid public base URL before enabling Checkout.",
            })
        }

        const isLocalhost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        if (
            !["https:", "http:"].includes(url.protocol)
            || (url.protocol === "http:" && !isLocalhost)
            || url.username || url.password || url.search || url.hash
        ) {
            throw createError({
                statusCode: 503,
                statusMessage: "Configure a public HTTPS base URL; HTTP is allowed only for localhost.",
            })
        }

        return url.href.replace(/\/+$/, "")
    }

    async getPaymentSession(sessionId: string): Promise<VerifiedPaymentSession> {
        const session = await this.getVerifiedCheckoutSession(sessionId)

        return {
            mode: session.mode as Checkout["mode"],
            status: session.status as VerifiedPaymentSession["status"],
            paid: session.payment_status === "paid",
            url: session.url ?? undefined,
        }
    }

    async inspectCheckoutSession(checkout: Pick<Checkout, "id" | "mode" | "total" | "currency" | "provider">): Promise<ProviderCheckoutSnapshot> {
        const sessionId = checkout.provider.sessionId
        if (!sessionId) {
            throw createError({
                statusCode: 500,
                statusMessage: "The stored Checkout has no Stripe Session ID.",
            })
        }

        const session = await this.getVerifiedCheckoutSession(sessionId)
        const subscriptionId = StripePaymentProvider.getStripeId(session.subscription)
        return {
            id: session.id,
            mode: session.mode as Checkout["mode"],
            status: session.status as VerifiedPaymentSession["status"],
            paid: session.payment_status === "paid",
            amountTotal: session.amount_total,
            currency: session.currency,
            checkoutId: session.client_reference_id ?? undefined,
            subscriptionId,
            matchesCheckout: session.id === sessionId
                && session.client_reference_id === checkout.id
                && session.mode === checkout.mode
                && session.amount_total === checkout.total
                && session.currency?.toLowerCase() === checkout.currency.toLowerCase()
                && (checkout.provider.subscriptionId === undefined || checkout.provider.subscriptionId === subscriptionId)
                && (checkout.mode !== "subscription" || session.status !== "complete" || session.payment_status !== "paid" || subscriptionId !== undefined),
        }
    }

    async expireCheckoutSession(checkout: Pick<Checkout, "id" | "mode" | "total" | "currency" | "provider">): Promise<VerifiedPaymentSession["status"]> {
        const sessionId = checkout.provider.sessionId
        if (!sessionId) {
            throw createError({
                statusCode: 409,
                statusMessage: "The stored Checkout has no Stripe Session ID.",
            })
        }

        const snapshot = await this.inspectCheckoutSession(checkout)
        if (!snapshot.matchesCheckout) {
            throw createError({
                statusCode: 502,
                statusMessage: "The Stripe Checkout Session does not match the stored Checkout.",
            })
        }
        if (snapshot.status !== "open") return snapshot.status

        const session = await this.stripe.checkout.sessions.expire(sessionId)
        const matchesCheckout = session.id === sessionId
            && session.client_reference_id === checkout.id
            && session.mode === checkout.mode
            && session.amount_total === checkout.total
            && session.currency?.toLowerCase() === checkout.currency.toLowerCase()
            && session.livemode === false
        if (!matchesCheckout || session.status !== "expired" || session.payment_status === "paid") {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe did not return a matching expired Checkout Session.",
            })
        }

        return "expired"
    }

    private async getVerifiedCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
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
        return session
    }

    async reconcileRefund(request: PaymentRefundRequest): Promise<PaymentRefundResult | undefined> {
        const paymentIntentId = await this.getRefundPaymentIntentId(request)
        const refund = await this.findRefundForOperation(request, paymentIntentId)
        return refund ? this.getRefundResult(refund, request, paymentIntentId) : undefined
    }

    async refundPayment(request: PaymentRefundRequest): Promise<PaymentRefundResult> {
        const paymentIntentId = await this.getRefundPaymentIntentId(request)
        const existingRefund = await this.findRefundForOperation(request, paymentIntentId)
        if (existingRefund) {
            return this.getRefundResult(existingRefund, request, paymentIntentId)
        }
        if (request.providerResourceId) {
            throw new PaymentOperationError("The stored Stripe Refund could not be reconciled.", "uncertain")
        }

        const charge = await this.getVerifiedCharge(null, paymentIntentId)
        if (!charge || charge.amount !== request.amount || charge.currency !== request.currency || charge.amount_refunded !== 0) {
            throw new PaymentOperationError("The stored payment does not match an eligible full-refund target, and no Refund for this operation was found.", "uncertain")
        }

        let refund: Stripe.Refund
        try {
            refund = await this.stripe.refunds.create({
                payment_intent: paymentIntentId,
                metadata: { payment_adjustment_id: request.operationId },
            }, {
                idempotencyKey: StripePaymentProvider.getIdempotencyKey(request.operationId, "refund"),
            })
        }
        catch (error) {
            throw StripePaymentProvider.toPaymentOperationError(error, "refund")
        }

        return this.getRefundResult(refund, request, paymentIntentId)
    }

    private async findRefundForOperation(request: PaymentRefundRequest, paymentIntentId: string): Promise<Stripe.Refund | undefined> {
        if (request.providerResourceId) {
            return await this.stripe.refunds.retrieve(request.providerResourceId)
        }

        let startingAfter: string | undefined
        while (true) {
            const page = startingAfter === undefined
                ? await this.stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 })
                : await this.stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100, starting_after: startingAfter })
            const existing = page.data.find(refund => refund.metadata?.payment_adjustment_id === request.operationId)
            if (existing) return existing
            if (!page.has_more) return undefined

            const lastRefund = page.data[page.data.length - 1]
            if (!lastRefund) {
                throw new PaymentOperationError("Stripe returned an incomplete Refund list during reconciliation.", "uncertain")
            }
            startingAfter = lastRefund.id
        }
    }

    private getRefundResult(refund: Stripe.Refund, request: PaymentRefundRequest, paymentIntentId: string): PaymentRefundResult {
        const validator = new Validator("StripeRefundResponse")
            .test(refund.id, id => typeof id === "string" && id.length > 0, "must have an ID", "id")
            .integer(refund.amount, "amount", { min: request.amount, max: request.amount })
            .regex(refund.currency, /^[a-z]{3}$/, "currency")
            .test(refund.currency, currency => currency === request.currency, "must match the stored payment currency", "currency")
            .in(refund.status, "status", ["pending", "requires_action", "succeeded", "failed", "canceled"])
            .test(refund.metadata?.payment_adjustment_id, id => id === request.operationId, "must match the local operation", "metadata.payment_adjustment_id")
            .test(StripePaymentProvider.getStripeId(refund.payment_intent), id => id === paymentIntentId, "must match the stored payment", "payment_intent")

        if (!validator.isValid()) {
            throw new PaymentOperationError("Stripe returned a Refund that could not be verified against the local operation.", "uncertain")
        }

        return {
            providerResourceId: refund.id,
            status: StripePaymentProvider.getRefundStatus(refund.status),
            failureReason: refund.failure_reason ?? undefined,
        }
    }

    async cancelSubscription(request: PaymentCancellationRequest): Promise<PaymentCancellationResult> {
        let subscription: Stripe.Subscription
        try {
            subscription = request.cancelAtPeriodEnd
                ? await this.stripe.subscriptions.update(request.providerSubscriptionId, { cancel_at_period_end: true }, {
                    idempotencyKey: StripePaymentProvider.getIdempotencyKey(request.operationId, "schedule-cancellation"),
                })
                : await this.stripe.subscriptions.cancel(request.providerSubscriptionId, { invoice_now: false, prorate: false }, {
                    idempotencyKey: StripePaymentProvider.getIdempotencyKey(request.operationId, "cancel-subscription"),
                })
        }
        catch (error) {
            throw StripePaymentProvider.toPaymentOperationError(error, "subscription cancellation")
        }

        const validator = new Validator("StripeSubscriptionCancellation")
            .test(subscription.livemode, liveMode => liveMode === false, "must be a test-mode subscription", "livemode")
            .test(subscription.id, id => id === request.providerSubscriptionId, "must match the requested subscription", "id")
            .boolean(subscription.cancel_at_period_end, "cancelAtPeriodEnd")
            .test(subscription.cancel_at_period_end, scheduled => scheduled === request.cancelAtPeriodEnd, "must match the requested cancellation timing", "cancelAtPeriodEnd")
            .test(subscription.status, status => request.cancelAtPeriodEnd ? status !== "canceled" : status === "canceled", "must reflect the requested cancellation", "status")

        if (!validator.isValid()) {
            throw new PaymentOperationError("Stripe returned an invalid subscription cancellation response.", "uncertain")
        }

        return {
            providerSubscriptionId: subscription.id,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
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
        else if (resource?.type === "payment_adjustment") {
            providerSessionId = resource.providerSessionId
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

    private static getRefundStatus(status: Stripe.Refund["status"]): PaymentRefundResult["status"] {
        return status === "succeeded" || status === "failed" || status === "canceled" ? status : "pending"
    }

    private async getRefundPaymentIntentId(request: PaymentRefundRequest): Promise<string> {
        if (request.providerSessionId) {
            const session = await this.stripe.checkout.sessions.retrieve(request.providerSessionId)
            const validator = new Validator("StripeRefundCheckout")
                .test(session.livemode, liveMode => liveMode === false, "must be a test-mode Checkout Session", "livemode")
                .in(session.mode, "mode", ["payment"])
                .in(session.status, "status", ["complete"])
                .in(session.payment_status, "payment_status", ["paid"])
                .integer(session.amount_total, "amountTotal", { min: request.amount, max: request.amount })
                .regex(session.currency, /^[a-z]{3}$/, "currency")
                .test(session.currency, currency => currency === request.currency, "must match the stored Checkout currency", "currency")

            if (!validator.isValid()) {
                throw createError({
                    statusCode: 409,
                    statusMessage: "The stored Checkout is not eligible for a full refund.",
                })
            }

            const paymentIntentId = StripePaymentProvider.getStripeId(session.payment_intent)
            if (paymentIntentId) return paymentIntentId
        }
        else if (request.providerInvoiceId) {
            const invoice = await this.stripe.invoices.retrieve(request.providerInvoiceId)
            const validator = new Validator("StripeRefundInvoice")
                .test(invoice.livemode, liveMode => liveMode === false, "must be a test-mode Invoice", "livemode")
                .in(invoice.status, "status", ["paid"])
                .integer(invoice.amount_paid, "amountPaid", { min: request.amount, max: request.amount })
                .regex(invoice.currency, /^[a-z]{3}$/, "currency")
                .test(invoice.currency, currency => currency === request.currency, "must match the stored Invoice currency", "currency")

            if (!validator.isValid()) {
                throw createError({
                    statusCode: 409,
                    statusMessage: "The stored membership Invoice is not eligible for a full refund.",
                })
            }

            const payments = await this.stripe.invoicePayments.list({ invoice: invoice.id, status: "paid", limit: 10 })
            const paymentIntents = payments.data
                .filter(payment => payment.status === "paid" && payment.payment.type === "payment_intent")
                .map(payment => StripePaymentProvider.getStripeId(payment.payment.payment_intent ?? null))
                .filter((id): id is string => id !== undefined)
            if (paymentIntents.length === 1) return paymentIntents[0]!
        }

        throw createError({
            statusCode: 409,
            statusMessage: "The provider payment could not be matched to one refundable payment.",
        })
    }

    private static getIdempotencyKey(operationId: string, action: string): string {
        return `${operationId}:${action}`.slice(0, 255)
    }

    private static toPaymentOperationError(error: unknown, action: string): PaymentOperationError {
        if (error instanceof Stripe.errors.StripeInvalidRequestError) {
            return new PaymentOperationError(`Stripe definitively rejected the ${action} request.`, "definitive")
        }
        return new PaymentOperationError(`The Stripe ${action} outcome could not be verified.`, "uncertain")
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
            case "v1.refund.created":
            case "v1.refund.updated":
            case "v1.refund.failed":
            case "v1.charge.refund.updated":
            case "v1.charge.refunded":
            case "v1.charge.dispute.created":
            case "v1.charge.dispute.updated":
            case "v1.charge.dispute.closed":
            case "v1.charge.dispute.funds_withdrawn":
            case "v1.charge.dispute.funds_reinstated":
                return { type: "payment.adjustment" }
            default:
                return undefined
        }
    }

    private static getInvoiceStatus(eventType: string, invoice: Stripe.Invoice): SubscriptionInvoice["status"] {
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

    private async getVerifiedCharge(chargeReference: string | Stripe.Charge | null, paymentIntentReference: string | Stripe.PaymentIntent | null): Promise<Stripe.Charge | undefined> {
        const chargeId = StripePaymentProvider.getStripeId(chargeReference)
        const paymentIntentId = StripePaymentProvider.getStripeId(paymentIntentReference)
        let charge: Stripe.Charge | undefined

        if (chargeId) {
            charge = await this.stripe.charges.retrieve(chargeId)
        }
        else if (paymentIntentId) {
            const charges = await this.stripe.charges.list({ payment_intent: paymentIntentId, limit: 10 })
            charge = charges.data.find(item => item.paid)
        }

        if (!charge) return undefined

        const validator = new Validator("StripeAdjustmentCharge")
            .test(charge.livemode, liveMode => liveMode === false, "must be a test-mode charge", "livemode")
            .integer(charge.amount, "amount", { min: 1 })
            .integer(charge.amount_refunded, "amount_refunded", { min: 0, max: charge.amount })
            .regex(charge.currency, /^[a-z]{3}$/, "currency")

        if (!validator.isValid()) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned invalid payment adjustment Charge data.",
                message: validator.errorMessage,
            })
        }

        return charge
    }

    private async findCorrelatedRefundForCharge(chargeId: string): Promise<Stripe.Refund | undefined> {
        let startingAfter: string | undefined
        while (true) {
            const page = startingAfter === undefined
                ? await this.stripe.refunds.list({ charge: chargeId, limit: 100 })
                : await this.stripe.refunds.list({ charge: chargeId, limit: 100, starting_after: startingAfter })
            const refund = page.data.find(item => typeof item.metadata?.payment_adjustment_id === "string")
            if (refund) return refund
            if (!page.has_more) return undefined

            const lastRefund = page.data[page.data.length - 1]
            if (!lastRefund) {
                throw new PaymentOperationError("Stripe returned an incomplete Refund list during event correlation.", "uncertain")
            }
            startingAfter = lastRefund.id
        }
    }

    private async getPaymentCorrelation(paymentIntentId?: string): Promise<{ invoiceId?: string, providerSessionId?: string }> {
        if (!paymentIntentId) return {}

        const invoicePayments = await this.stripe.invoicePayments.list({
            payment: { type: "payment_intent", payment_intent: paymentIntentId },
            limit: 1,
        })
        const invoicePayment = invoicePayments.data[0]
        if (invoicePayment) {
            if (invoicePayment.livemode) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "Stripe returned a live-mode InvoicePayment for a payment adjustment.",
                })
            }
            const invoiceId = StripePaymentProvider.getStripeId(invoicePayment.invoice)
            if (invoiceId) return { invoiceId }
        }

        const sessions = await this.stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 })
        const session = sessions.data[0]
        if (!session) return {}
        if (session.livemode) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned a live-mode Checkout Session for a payment adjustment.",
            })
        }
        if (session.status !== "complete" || session.payment_status !== "paid") return {}

        return { providerSessionId: session.id }
    }

    private async getRefundResource(event: Extract<ReturnType<Stripe["parseEventNotification"]>, { type: "v1.refund.created" | "v1.refund.updated" | "v1.refund.failed" | "v1.charge.refund.updated" }>): Promise<PaymentResource> {
        return await this.getRefundResourceForRefund(await event.fetchRelatedObject())
    }

    private async getRefundResourceForRefund(refund: Stripe.Refund, charge?: Stripe.Charge): Promise<PaymentResource> {

        const validator = new Validator("StripeRefund")
            .test(refund.id, id => typeof id === "string" && id.length > 0, "must have an ID", "id")
            .integer(refund.amount, "amount", { min: 1 })
            .regex(refund.currency, /^[a-z]{3}$/, "currency")
            .in(refund.status, "status", ["pending", "requires_action", "succeeded", "failed", "canceled"])

        if (!validator.isValid()) {
            throw createError({
                statusCode: 502,
                statusMessage: "Stripe returned invalid payment adjustment Refund data.",
                message: validator.errorMessage,
            })
        }

        const verifiedCharge = charge ?? await this.getVerifiedCharge(refund.charge, refund.payment_intent)
        const paymentIntentId = StripePaymentProvider.getStripeId(refund.payment_intent)
            ?? StripePaymentProvider.getStripeId(verifiedCharge?.payment_intent ?? null)

        const correlation = await this.getPaymentCorrelation(paymentIntentId)
        const status = StripePaymentProvider.getRefundStatus(refund.status)

        return {
            type: "payment_adjustment",
            kind: "refund",
            id: refund.id,
            status,
            amount: refund.amount,
            currency: refund.currency,
            operationId: refund.metadata?.payment_adjustment_id ?? undefined,
            invoiceId: correlation.invoiceId,
            providerSessionId: correlation.providerSessionId,
            chargeAmount: verifiedCharge?.amount,
            refundedAmount: verifiedCharge?.amount_refunded,
            fullRefund: verifiedCharge ? verifiedCharge.amount_refunded >= verifiedCharge.amount : undefined,
            reason: refund.reason ?? undefined,
            failureReason: refund.failure_reason ?? undefined,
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
                    mode: session.mode as Checkout["mode"],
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
            case "v1.refund.created":
            case "v1.refund.updated":
            case "v1.refund.failed":
            case "v1.charge.refund.updated":
                return await this.getRefundResource(event)
            case "v1.charge.refunded": {
                const charge = await event.fetchRelatedObject()
                const validator = new Validator("StripeRefundedCharge")
                    .test(charge.livemode, liveMode => liveMode === false, "must be a test-mode charge", "livemode")
                    .integer(charge.amount, "amount", { min: 1 })
                    .integer(charge.amount_refunded, "amount_refunded", { min: 1, max: charge.amount })
                    .regex(charge.currency, /^[a-z]{3}$/, "currency")

                if (!validator.isValid()) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned invalid refunded Charge data.",
                        message: validator.errorMessage,
                    })
                }

                const correlatedRefund = await this.findCorrelatedRefundForCharge(charge.id)
                if (correlatedRefund) {
                    return await this.getRefundResourceForRefund(correlatedRefund, charge)
                }

                const paymentIntentId = StripePaymentProvider.getStripeId(charge.payment_intent)
                const correlation = await this.getPaymentCorrelation(paymentIntentId)
                return {
                    type: "payment_adjustment",
                    kind: "refund",
                    id: charge.id,
                    status: "succeeded",
                    amount: charge.amount_refunded,
                    currency: charge.currency,
                    invoiceId: correlation.invoiceId,
                    providerSessionId: correlation.providerSessionId,
                    chargeAmount: charge.amount,
                    refundedAmount: charge.amount_refunded,
                    fullRefund: charge.amount_refunded >= charge.amount,
                }
            }
            case "v1.charge.dispute.created":
            case "v1.charge.dispute.updated":
            case "v1.charge.dispute.closed":
            case "v1.charge.dispute.funds_withdrawn":
            case "v1.charge.dispute.funds_reinstated": {
                const dispute = await event.fetchRelatedObject()
                const validator = new Validator("StripeDispute")
                    .test(dispute.id, id => typeof id === "string" && id.length > 0, "must have an ID", "id")
                    .test(dispute.livemode, liveMode => liveMode === false, "must be a test-mode dispute", "livemode")
                    .integer(dispute.amount, "amount", { min: 1 })
                    .regex(dispute.currency, /^[a-z]{3}$/, "currency")

                if (!validator.isValid()) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "Stripe returned invalid payment adjustment Dispute data.",
                        message: validator.errorMessage,
                    })
                }

                const charge = await this.getVerifiedCharge(dispute.charge, dispute.payment_intent)
                const paymentIntentId = StripePaymentProvider.getStripeId(dispute.payment_intent)
                    ?? StripePaymentProvider.getStripeId(charge?.payment_intent ?? null)
                const correlation = await this.getPaymentCorrelation(paymentIntentId)
                return {
                    type: "payment_adjustment",
                    kind: "dispute",
                    id: dispute.id,
                    status: ["won", "lost", "prevented", "warning_closed"].includes(dispute.status) ? "closed" : "open",
                    amount: dispute.amount,
                    currency: dispute.currency,
                    invoiceId: correlation.invoiceId,
                    providerSessionId: correlation.providerSessionId,
                    reason: dispute.reason,
                }
            }
            default:
                return undefined
        }
    }
}
