import { createError } from "h3"
import type { CreateSubscriptionCheckoutRequest, MembershipOffer, PaymentProviderConfig, Product, SubscriptionInterval } from "@@/shared/types/payments"
import { ProductManager } from "./ProductManager"

export class SubscriptionPurchaseWorkflow {
    constructor(private readonly config: PaymentProviderConfig) {}

    static async getMembershipOffers(): Promise<MembershipOffer[]> {
        return (await ProductManager.getActiveProductsByType("membership"))
            .map(product => SubscriptionPurchaseWorkflow.asMembershipOffer(product))
    }

    async prepareCheckout(userId: string, productId: string): Promise<CreateSubscriptionCheckoutRequest> {
        const [product] = await ProductManager.getProductsByIds([productId])
        if (!product || product.status !== "active" || product.type !== "membership" || product.billing.mode !== "subscription") {
            throw createError({ statusCode: 400, statusMessage: "This membership offer is not available." })
        }

        const offer = SubscriptionPurchaseWorkflow.asMembershipOffer(product)
        const interval = offer.billing.interval
        if (!interval) {
            throw createError({ statusCode: 500, statusMessage: "The active membership offer has no billing interval." })
        }

        return {
            userId,
            currency: this.config.payments.currency,
            item: {
                name: offer.name,
                price: offer.price,
                quantity: 1,
                product: offer.id,
                type: offer.type,
                fulfillment: offer.fulfillment,
                status: "pending",
                subscription: { interval },
            },
        }
    }

    private static asMembershipOffer(product: Product): MembershipOffer {
        const interval = product.billing.interval
        const tier = product.fulfillment.tier
        if (product.type !== "membership" || product.status !== "active" || product.billing.mode !== "subscription"
            || !SubscriptionPurchaseWorkflow.isInterval(interval)
            || typeof tier !== "string" || tier.length === 0) {
            throw createError({
                statusCode: 500,
                statusMessage: "The active membership product has an invalid billing or fulfillment definition.",
            })
        }
        return product as MembershipOffer
    }

    private static isInterval(value: unknown): value is SubscriptionInterval {
        return value === "week" || value === "month" || value === "year"
    }
}
