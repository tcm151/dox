import { createError, type H3Event } from "h3"
import type { Checkout, CheckoutMode, CheckoutResult, PaymentSession, CreateCheckoutRequest, PaymentConfirmation, PaymentProvider, PaymentProviderConstructor } from "@@/shared/types/payments"
import { PaymentManager } from "./PaymentManager"
import { StripePaymentProvider } from "./StripePaymentProvider"

const StripeProvider: PaymentProviderConstructor<H3Event> = StripePaymentProvider

interface PaymentReceipt {
    duplicate: boolean
    confirmation: PaymentConfirmation
    checkout: Checkout | undefined
}

export class PaymentService {
    private readonly provider: PaymentProvider
    private readonly paymentManager: PaymentManager

    constructor(
        event: H3Event,
        options: { provider?: PaymentProvider; paymentManager?: PaymentManager } = {},
    ) {
        const provider = options.provider ?? new StripeProvider(event)
        this.provider = provider
        this.paymentManager = options.paymentManager ?? new PaymentManager(provider.id)
    }

    static getPaymentCurrency(): string {
        const configuredCurrency = useRuntimeConfig().payments.currency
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

    async createCheckout(request: CreateCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.paymentManager.createCheckout(request)
        return await this.createProviderCheckout(checkout)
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

        await this.paymentManager.markCheckoutExpired(checkout.id)
        return { status: "expired", mode: checkout.mode }
    }

    async resumeCheckoutForUser(userId: string, checkoutId: string, mode?: CheckoutMode): Promise<CheckoutResult> {
        const checkout = await this.paymentManager.getCheckoutForUser(userId, checkoutId)
        if (mode !== undefined && checkout.mode !== mode) {
            throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
        }
        return await this.resumeCheckout(checkout)
    }

    async retryCheckout(userId: string, checkoutId: string): Promise<CheckoutResult> {
        const checkout = await this.paymentManager.getCheckoutForUser(userId, checkoutId)
        if (checkout.status !== "expired" && checkout.status !== "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only expired or failed checkouts can be retried.",
            })
        }

        const newSession = await this.createCheckout({
            userId,
            mode: checkout.mode,
            items: checkout.items,
            currency: checkout.currency,
        })
        return { status: "redirect", mode: checkout.mode, url: newSession.url }
    }

    async confirmPayment(rawBody: Buffer, signature: string): Promise<PaymentReceipt> {
        const confirmation = await this.provider.confirmPayment(rawBody, signature)
        const checkout = await this.paymentManager.findCheckoutByProviderSessionId(confirmation.providerSessionId)

        let duplicate: boolean
        if (checkout && confirmation.status === "complete") {
            if (confirmation.resource?.type !== "checkout_session" || confirmation.resource.mode !== checkout.mode) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The payment provider returned a Checkout Session with a mismatched mode.",
                })
            }
            duplicate = await this.paymentManager.completeCheckout(confirmation, checkout)
        }
        else if (checkout && confirmation.status === "expired") {
            duplicate = await this.paymentManager.expireCheckout(confirmation, checkout.id)
        }
        else {
            duplicate = await this.paymentManager.recordPaymentEvent(confirmation, checkout?.id)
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
            await this.paymentManager.openCheckout(checkout.id, session.id)
            return session
        }
        catch (error) {
            await this.paymentManager.failCheckout(checkout.id)
            throw error
        }
    }
}
