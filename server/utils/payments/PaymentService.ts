import { createError } from "h3"
import type { Checkout, CheckoutMode, CheckoutResult, PaymentSession, CreateProductCheckoutRequest, CreateSubscriptionCheckoutRequest, PaymentCancellationRequest, PaymentCancellationResult, PaymentConfirmation, PaymentProvider, PaymentProviderConfig, PaymentRefundRequest, PaymentRefundResult } from "@@/shared/types/payments"
import { PaymentManager } from "./PaymentManager"
import { StripePaymentProvider } from "./StripePaymentProvider"

interface PaymentReceipt {
    duplicate: boolean
    confirmation: PaymentConfirmation
    checkout: Checkout | undefined
}

export class PaymentService {
    private readonly provider: PaymentProvider
    private readonly payments: PaymentManager

    constructor(
        config: PaymentProviderConfig,
        options: { provider?: PaymentProvider; paymentManager?: PaymentManager } = {},
    ) {
        if (options.provider) {
            this.provider = options.provider
            this.payments = options.paymentManager ?? new PaymentManager(config)
            return
        }

        const providerId = config.payments.provider.trim()
        if (!providerId) {
            throw createError({
                statusCode: 500,
                statusMessage: "A payment provider must be configured.",
            })
        }

        if (providerId !== "stripe") {
            throw createError({
                statusCode: 500,
                statusMessage: "The configured payment provider is not supported.",
            })
        }

        this.provider = new StripePaymentProvider(config)
        this.payments = options.paymentManager ?? new PaymentManager(config)
    }

    static normalizePaymentCurrency(configuredCurrency: string): string {
        if (typeof configuredCurrency !== "string" || !/^[a-z]{3}$/i.test(configuredCurrency)) {
            throw createError({
                statusCode: 500,
                statusMessage: "The configured payment currency must be a three-letter currency code.",
            })
        }

        const currency = configuredCurrency.toUpperCase()
        const fractionDigits = new Intl.NumberFormat("en-US", {
            style: "currency",
            currency,
        }).resolvedOptions().maximumFractionDigits

        if (fractionDigits !== 2) {
            throw createError({
                statusCode: 500,
                statusMessage: "The configured payment currency must use two decimal places.",
            })
        }

        return currency.toLowerCase()
    }

    async createProductCheckout(request: CreateProductCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.payments.createProductCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    async createSubscriptionCheckout(request: CreateSubscriptionCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.payments.createSubscriptionCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    async refundPayment(request: PaymentRefundRequest): Promise<PaymentRefundResult> {
        return await this.provider.refundPayment(request)
    }

    async cancelSubscription(request: PaymentCancellationRequest): Promise<PaymentCancellationResult> {
        return await this.provider.cancelSubscription(request)
    }

    canRetryPaymentOperation(createdAt: string): boolean {
        return this.provider.canRetryPaymentOperation(createdAt)
    }

    async resumeCheckout(checkout: Checkout): Promise<CheckoutResult> {
        if (checkout.status !== "open") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only open checkouts can be resumed.",
            })
        }

        if (!checkout.provider.sessionId) {
            throw createError({
                statusCode: 409,
                statusMessage: "This checkout has no provider session to resume.",
            })
        }

        const session = await this.provider.getPaymentSession(checkout.provider.sessionId)
        if (session.mode !== checkout.mode) {
            throw createError({
                statusCode: 502,
                statusMessage: "The provider Checkout Session mode does not match the stored checkout.",
            })
        }

        if (session.status === "open") {
            if (!session.url) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The payment provider did not return a URL for the open Checkout Session.",
                })
            }

            return { status: "redirect", mode: checkout.mode, url: session.url }
        }

        if (session.status === "complete") {
            return {
                status: "complete",
                mode: checkout.mode,
                sessionId: checkout.provider.sessionId,
            }
        }

        await this.payments.markCheckoutExpired(checkout.id)
        return { status: "expired", mode: checkout.mode }
    }

    async resumeCheckoutForUser(userId: string, checkoutId: string, mode?: CheckoutMode): Promise<CheckoutResult> {
        const checkout = await this.payments.getCheckoutForUser(userId, checkoutId)
        if (mode !== undefined && checkout.mode !== mode) {
            throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
        }
        return await this.resumeCheckout(checkout)
    }

    async retryCheckout(userId: string, checkoutId: string): Promise<CheckoutResult> {
        const checkout = await this.payments.getCheckoutForUser(userId, checkoutId)
        if (checkout.status !== "expired" && checkout.status !== "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only expired or failed checkouts can be retried.",
            })
        }

        let newSession: PaymentSession
        if (checkout.mode === "subscription") {
            const [item] = checkout.items
            const product = item?.product
            if (checkout.items.length !== 1 || !item || typeof product !== "string") {
                throw createError({
                    statusCode: 500,
                    statusMessage: "The stored subscription Checkout has an invalid membership offer.",
                })
            }
            newSession = await this.createSubscriptionCheckout({
                userId,
                item: { ...item, product },
                currency: checkout.currency,
            })
        }
        else {
            newSession = await this.createProductCheckout({
                userId,
                items: checkout.items,
                currency: checkout.currency,
            })
        }
        return { status: "redirect", mode: checkout.mode, url: newSession.url }
    }

    async confirmPayment(rawBody: Buffer, signature: string): Promise<PaymentReceipt> {
        const confirmation = await this.provider.confirmPayment(rawBody, signature)
        const checkout = await this.payments.findCheckoutByProviderSessionId(confirmation.providerSessionId)

        let duplicate: boolean
        if (checkout && confirmation.status === "complete") {
            if (confirmation.resource?.type !== "checkout_session" || confirmation.resource.mode !== checkout.mode) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The payment provider returned a Checkout Session with a mismatched mode.",
                })
            }
            duplicate = await this.payments.completeCheckout(confirmation, checkout)
        }
        else if (checkout && confirmation.status === "expired") {
            duplicate = await this.payments.expireCheckout(confirmation, checkout.id)
        }
        else {
            duplicate = await this.payments.recordPaymentEvent(confirmation, checkout?.id)
        }

        return {
            confirmation,
            checkout,
            duplicate,
        }
    }

    private async createProviderCheckout(checkout: Checkout): Promise<PaymentSession> {
        try {
            const session = await this.provider.startPayment(checkout)
            await this.payments.openCheckout(checkout.id, session.id)
            return session
        }
        catch (error) {
            await this.payments.failCheckout(checkout.id)
            throw error
        }
    }
}
