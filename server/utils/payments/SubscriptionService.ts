import { createError, isError } from "h3"
import type { Checkout, PaymentAction, PaymentConfirmation, PaymentProviderConfig, PaymentResource, SubscriptionInterval } from "@@/shared/types/payments"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { NotificationManager } from "../repos/NotificationManager"
import { SubscriptionManager } from "./SubscriptionManager"

const stipendAmounts: Record<SubscriptionInterval, number> = {
    week: 236,
    month: 1_024,
    year: 12_288,
}

export class SubscriptionService {
    private readonly manager: SubscriptionManager

    constructor(config: PaymentProviderConfig) {
        this.manager = new SubscriptionManager(config)
    }

    async processConfirmation(confirmation: PaymentConfirmation, matchedCheckout?: Checkout): Promise<void> {
        const resource = confirmation.resource
        if (!resource) return

        if (resource.type === "checkout_session") {
            if (resource.mode !== "subscription" || confirmation.status !== "complete") return
            if (!resource.subscriptionId) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The payment provider did not return a subscription ID for the completed subscription Checkout.",
                })
            }
            if (matchedCheckout && resource.checkoutId && matchedCheckout.id !== resource.checkoutId) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The payment provider returned a Checkout correlation ID that does not match the stored Checkout.",
                })
            }

            const checkout = matchedCheckout ?? await this.findCheckout(resource.checkoutId, resource.subscriptionId)
            if (!checkout) return

            await this.linkSubscription(checkout.id, resource.subscriptionId)
            return
        }

        if (resource.type === "invoice") {
            if (confirmation.action?.type !== "invoice.updated" || !resource.subscriptionId) return
            await this.processInvoice(resource)
            return
        }

        const action = confirmation.action
        if ((action?.type === "subscription.changed" || action?.type === "subscription.ended") && resource.type === "subscription") {
            await this.processSubscription(action, resource)
        }
    }

    async cleanupExpired(): Promise<void> {
        await this.manager.cleanupExpired()
    }

    async applyVerifiedCancellation(subscriptionId: string, cancelAtPeriodEnd: boolean): Promise<void> {
        if (cancelAtPeriodEnd) {
            await this.manager.cancelLater(subscriptionId, true)
            return
        }

        await this.manager.cancel(subscriptionId, false, new Date())
    }

    private async processInvoice(resource: Extract<PaymentResource, { type: "invoice" }>): Promise<void> {
        const providerSubscriptionId = resource.subscriptionId
        if (!providerSubscriptionId) return

        const checkout = await this.findCheckout(resource.checkoutId, providerSubscriptionId)
        if (!checkout) return

        const stipend = SubscriptionService.getTokenStipend(checkout.items)
        const subscriptionId = await this.linkSubscription(checkout.id, providerSubscriptionId)
        const storedInvoiceStatus = await this.manager.recordInvoiceReceipt(
            subscriptionId,
            {
                id: resource.id,
                status: resource.status,
                amount: resource.amount,
                currency: resource.currency,
                periodStart: resource.periodStart,
                periodEnd: resource.periodEnd,
                paidAt: resource.paidAt,
            },
        )
        if (storedInvoiceStatus !== "paid") return

        const result = await this.manager.awardSubscriptionBenefits(subscriptionId, resource.id, stipend)
        await this.manager.updateSubscriptionPeriod(subscriptionId, resource.id)

        if (result.created && result.status === "skipped") {
            await NotificationManager.send({
                actor: null,
                recipient: result.userId,
                context: result.userId,
                title: "Membership token stipend skipped",
                message: `Your ${result.tokens.toLocaleString("en-CA")}-token membership stipend was skipped because it would exceed the ${tokenBalanceLimit.toLocaleString("en-CA")}-token wallet limit. This stipend was not queued.`,
            })
        }
    }

    private async processSubscription(
        action: Extract<PaymentAction, { type: "subscription.changed" | "subscription.ended" }>,
        resource: Extract<PaymentResource, { type: "subscription" }>,
    ): Promise<void> {
        const checkout = await this.findCheckout(resource.checkoutId, resource.id)
        if (!checkout) return

        const subscriptionId = await this.linkSubscription(checkout.id, resource.id)
        if (action.type === "subscription.ended") {
            await this.manager.cancel(
                subscriptionId,
                resource.cancelAtPeriodEnd,
                action.occurredAt,
            )
            return
        }

        await this.manager.cancelLater(subscriptionId, resource.cancelAtPeriodEnd)
    }

    private async linkSubscription(checkoutId: string, providerSubscriptionId: string): Promise<string> {
        await this.manager.storeProviderSubscriptionId(checkoutId, providerSubscriptionId)

        const existingSubscription = await this.manager.getSubscriptionForCheckout(checkoutId)
        if (existingSubscription) return existingSubscription

        try {
            return await this.manager.createSubscriptionForCheckout(checkoutId)
        }
        catch (error) {
            if (!isError(error) || error.statusCode !== 409) throw error

            const concurrentSubscription = await this.manager.getSubscriptionForCheckout(checkoutId)
            if (concurrentSubscription) return concurrentSubscription
            throw error
        }
    }

    private async findCheckout(checkoutId?: string, providerSubscriptionId?: string) {
        const checkout = await this.manager.findCheckout(checkoutId, providerSubscriptionId)
        if (!checkout && checkoutId) {
            throw createError({
                statusCode: 404,
                statusMessage: "The provider subscription does not match a stored Checkout.",
            })
        }
        return checkout
    }

    private static getTokenStipend(items: Checkout["items"]): { interval: SubscriptionInterval, tokens: number } {
        if (items.length !== 1 || !items[0]) {
            throw createError({
                statusCode: 500,
                statusMessage: "The stored membership Checkout must contain exactly one offer.",
            })
        }

        const item = items[0]
        const interval = item.subscription?.interval
        if (item.type !== "membership" || !item.product
            || typeof item.fulfillment?.tier !== "string" || item.fulfillment.tier.length === 0
            || item.quantity !== 1
            || (interval !== "week" && interval !== "month" && interval !== "year")) {
            throw createError({
                statusCode: 500,
                statusMessage: "The stored membership Checkout has an invalid benefit snapshot.",
            })
        }

        return { interval, tokens: stipendAmounts[interval] }
    }
}
