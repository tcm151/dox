import { createError, type H3Event } from "h3"
import type { CartItem, Checkout, CheckoutMode, CheckoutRetryResult, CheckoutResumeResult, CheckoutSession, PaymentConfirmation, PaymentProvider } from "@@/shared/types/payments"
import { tokenPurchaseBaselineCanadianDollars } from "../../shared/utils/tokenEconomy"
import { PaymentManager } from "./PaymentManager"
import { StripePaymentProvider } from "./payments/StripePaymentProvider"

interface PaymentReceipt {
    duplicate: boolean
    confirmation: PaymentConfirmation
    checkout: Checkout | undefined
}

export class PaymentService {
    private readonly provider: PaymentProvider
    private readonly paymentManager: PaymentManager

    constructor(
        provider: PaymentProvider,
        options: { paymentManager?: PaymentManager } = {},
    ) {
        this.provider = provider
        this.paymentManager = options.paymentManager ?? new PaymentManager(provider.id)
    }

    static createPayment(event: H3Event) {
        const config = useRuntimeConfig(event)
        const provider = new StripePaymentProvider(config.stripe.secretKey, config.stripe.webhookSecret, config.public.baseUrl)
        return new PaymentService(provider)
    }

    async startCheckout(userId: string, mode: CheckoutMode): Promise<CheckoutSession> {
        const item = mode === "subscription" ? PaymentService.getSubscriptionItem() : PaymentService.getOneTimeItem()
        return await this.openCheckout(userId, mode, [item], item.currency)
    }

    async resumeCheckout(userId: string, checkoutId: string): Promise<CheckoutResumeResult> {
        const checkout = await this.paymentManager.getCheckoutForUser(userId, checkoutId)

        if (checkout.status !== "open") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only open checkouts can be resumed.",
            })
        }

        if (!checkout.providerCheckoutId) {
            throw createError({
                statusCode: 409,
                statusMessage: "This checkout has no provider session to resume.",
            })
        }

        const session = await this.provider.getCheckoutSession(checkout.providerCheckoutId)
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
                    statusMessage: "Stripe did not return a URL for the open Checkout Session.",
                })
            }

            return { status: "redirect", mode: checkout.mode, url: session.url }
        }

        if (session.status === "complete") {
            return {
                status: "complete",
                mode: checkout.mode,
                sessionId: checkout.providerCheckoutId,
            }
        }

        await this.paymentManager.markCheckoutExpired(checkout.id)
        return { status: "expired", mode: checkout.mode }
    }

    async retryCheckout(userId: string, checkoutId: string): Promise<CheckoutRetryResult> {
        const checkout = await this.paymentManager.getCheckoutForUser(userId, checkoutId)
        if (checkout.status !== "expired" && checkout.status !== "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only expired or failed checkouts can be retried.",
            })
        }

        const newSession = await this.openCheckout(userId, checkout.mode, checkout.items, checkout.currency)
        return { status: "redirect", mode: checkout.mode, url: newSession.url }
    }

    async confirmTransaction(rawBody: Buffer, signature: string): Promise<PaymentReceipt> {
        const confirmation = await this.provider.confirmTransaction(rawBody, signature)
        const checkout = await this.paymentManager.findCheckoutByProviderCheckoutId(confirmation.providerCheckoutId)
        let duplicate: boolean
        if (checkout && confirmation.checkoutStatus === "complete") {
            duplicate = await this.paymentManager.completeCheckout(confirmation, checkout.id)
        }
        else if (checkout && confirmation.checkoutStatus === "expired") {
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

    private async openCheckout(userId: string, mode: CheckoutMode, items: CartItem[], currency: string): Promise<CheckoutSession> {
        const checkout = await this.paymentManager.createCheckout({ userId, mode, items, currency })
        try {
            let session = await this.provider.createCheckoutSession(checkout)
            await this.paymentManager.openCheckout(checkout.id, session.id)
            return session
        }
        catch (error) {
            await this.paymentManager.failCheckout(checkout.id)
            throw error
        }
    }

    private static getOneTimeItem(): CartItem {
        return {
            name: "ClassicForum payment sandbox prototype",
            price: tokenPurchaseBaselineCanadianDollars * 100,
            currency: "cad",
            quantity: 1,
        }
    }

    private static getSubscriptionItem(): CartItem {
        return {
            name: "ClassicForum monthly subscription sandbox prototype",
            price: tokenPurchaseBaselineCanadianDollars * 100,
            currency: "cad",
            quantity: 1,
            subscription: { interval: "month" },
        }
    }
}
