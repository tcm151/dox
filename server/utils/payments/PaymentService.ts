import { createError, isError } from "h3"
import type { NitroRuntimeConfig } from "nitropack/types"
import { PaymentOperationError } from "../../../shared/types/payments"
import type { Checkout, CheckoutMode, CheckoutResult, PaymentSession, CreateProductCheckoutRequest, CreateSubscriptionCheckoutRequest, PaymentAction, PaymentAdjustmentActionReview, PaymentCancellationRequest, PaymentCancellationResult, PaymentConfirmation, PaymentOperationResolution, PaymentProvider, PaymentRefundRequest, PaymentRefundResult, PaymentResource, SubscriptionInterval } from "@@/shared/types/payments"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { CancellationManager } from "./CancellationManager"
import { PaymentAdjustmentManager } from "./PaymentAdjustmentManager"
import { CheckoutManager } from "./CheckoutManager"
import { PaymentEventManager } from "./PaymentEventManager"
import { PaymentRecoveryManager } from "./PaymentRecoveryManager"
import { RefundManager } from "./RefundManager"
import { StripePaymentProvider } from "./StripePaymentProvider"
import { ProductPurchaseWorkflow } from "./ProductPurchaseWorkflow"
import { SubscriptionManager } from "./SubscriptionManager"
import { NotificationManager } from "../repos/NotificationManager"

interface PaymentReceipt {
    duplicate: boolean
    confirmation: PaymentConfirmation
    checkout: Checkout | undefined
}

type PaymentServiceRuntimeConfig = Pick<NitroRuntimeConfig, "payments" | "stripe" | "public">

const stipendAmounts: Record<SubscriptionInterval, number> = {
    week: 236,
    month: 1_024,
    year: 12_288,
}

export class PaymentService {
    private readonly provider: PaymentProvider
    private readonly checkouts: CheckoutManager
    private readonly events: PaymentEventManager
    private readonly refunds: RefundManager
    private readonly products: ProductPurchaseWorkflow
    private readonly adjustments: PaymentAdjustmentManager
    private readonly cancellations: CancellationManager
    private readonly subscriptions: SubscriptionManager

    constructor(provider: PaymentProvider, options: { currency: string, checkoutManager?: CheckoutManager }) {
        this.provider = provider
        this.checkouts = options.checkoutManager ?? new CheckoutManager()
        this.events = new PaymentEventManager()
        this.refunds = new RefundManager(options.currency)
        this.products = new ProductPurchaseWorkflow(options.currency)
        this.adjustments = new PaymentAdjustmentManager()
        this.cancellations = new CancellationManager(options.currency)
        this.subscriptions = new SubscriptionManager()
    }

    static fromRuntimeConfig(config: PaymentServiceRuntimeConfig): PaymentService {
        PaymentService.getConfiguredProviderId(config)

        return new PaymentService(new StripePaymentProvider({
            secretKey: config.stripe.secretKey,
            webhookSecret: config.stripe.webhookSecret,
            publicBaseUrl: config.public.baseUrl,
        }), { currency: config.payments.currency })
    }

    static async ensureProviderConfigured(config: PaymentServiceRuntimeConfig): Promise<void> {
        const providerId = PaymentService.getConfiguredProviderId(config)
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists(appSettings:default) {
                    fn::http(500, "Application settings are unavailable.");
                };
                IF appSettings:default.payments.provider = NONE {
                    UPDATE appSettings:default SET payments.provider = $provider;
                };
                IF appSettings:default.payments.provider != $provider {
                    fn::http(500, "The configured payment provider does not match the provider locked for this installation.");
                };
            `)
            .addTransaction()
            .addParameter("provider", providerId)
            .execute()
    }

    static async cleanupExpiredSubscriptions(): Promise<void> {
        await new SubscriptionManager()
            .cleanupExpired()
    }

    static async resolveRecovery(
        currency: string,
        operationId: string,
        actorId: string,
        outcome: PaymentOperationResolution,
        providerResourceId?: string,
    ): Promise<void> {
        const operation = await new PaymentRecoveryManager()
            .getOperationKind(operationId)

        if (operation === null) {
            throw createError({ statusCode: 404, statusMessage: "Payment operation not found." })
        }

        const refunds = new RefundManager(currency)
        const cancellations = new CancellationManager(currency)

        if (operation === "voluntary_refund") {
            const refund = await refunds.resolveReview(operationId, actorId, outcome, providerResourceId)
            if (refund.targetType === "subscriptionInvoice" && (refund.status === "failed" || refund.status === "canceled")) {
                await cancellations.schedulePeriodEndAfterRefundFailure(refund.target, actorId)
            }
            return
        }

        if (operation === "membership_cancellation") {
            if (outcome !== "provider_succeeded" && outcome !== "no_action") {
                throw createError({
                    statusCode: 400,
                    statusMessage: "Membership cancellation recovery supports provider success or no action.",
                })
            }
            await cancellations.resolveAdminCancellation(operationId, actorId, outcome)
            return
        }

        throw createError({ statusCode: 404, statusMessage: "Local payment operation not found." })
    }

    private static getConfiguredProviderId(config: PaymentServiceRuntimeConfig): string {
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
        return providerId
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
        const checkout = await this.checkouts.createProductCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    async createSubscriptionCheckout(request: CreateSubscriptionCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.checkouts.createSubscriptionCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    async refundPayment(request: PaymentRefundRequest): Promise<PaymentRefundResult> {
        return await this.provider.refundPayment(request)
    }

    async reconcileRefund(request: PaymentRefundRequest): Promise<PaymentRefundResult | undefined> {
        return await this.provider.reconcileRefund(request)
    }

    async cancelSubscription(request: PaymentCancellationRequest): Promise<PaymentCancellationResult> {
        return await this.provider.cancelSubscription(request)
    }

    canRetryPaymentOperation(createdAt: string): boolean {
        return this.provider.canRetryPaymentOperation(createdAt)
    }

    async refund(targetId: string, actorId: string, admin = false): Promise<PaymentAdjustmentActionReview> {
        const operation = await this.refunds.reserveRefund(targetId, actorId, admin)
        if (operation.status === "completed" || operation.status === "failed" || operation.status === "canceled") return operation
        if (operation.status === "review" && operation.reason !== undefined) {
            throw createError({
                statusCode: 409,
                statusMessage: "This refund has a provider conflict or wallet issue and requires administrator review.",
            })
        }

        if (!operation.providerSessionId && !operation.providerInvoiceId) {
            await this.refunds.markRefundUncertain(operation.id)
            throw createError({
                statusCode: 500,
                statusMessage: "The refund operation has no stored provider payment reference.",
            })
        }

        const request = {
            operationId: operation.id,
            amount: operation.amount,
            currency: operation.currency,
            providerSessionId: operation.providerSessionId,
            providerInvoiceId: operation.providerInvoiceId,
            providerResourceId: operation.providerResourceId,
        }

        if (!this.canRetryPaymentOperation(operation.createdAt)) {
            await this.refunds.markRefundUncertain(operation.id)

            let result: PaymentRefundResult | undefined
            try {
                result = await this.reconcileRefund(request)
            }
            catch (error) {
                if (error instanceof PaymentOperationError) {
                    throw createError({
                        statusCode: 502,
                        statusMessage: "The existing provider refund could not be verified; the operation remains held for review.",
                    })
                }
                throw error
            }

            if (!result) {
                throw createError({
                    statusCode: 409,
                    statusMessage: "No existing provider refund was found; administrator reconciliation is required.",
                })
            }
            if (!result.providerResourceId) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The provider reconciliation returned a refund without a resource ID.",
                })
            }

            await this.refunds.recordRefundResult(operation.id, result)
            const reconciled = await this.refunds.getRefundOperation(operation.id)
            if (reconciled.status === "review") {
                throw createError({
                    statusCode: 409,
                    statusMessage: "The reconciled refund requires administrator review.",
                })
            }
            return reconciled
        }

        try {
            const result = await this.refundPayment(request)
            if (result.status !== "failed" && !result.providerResourceId) {
                await this.refunds.markRefundUncertain(operation.id)
                throw createError({
                    statusCode: 502,
                    statusMessage: "The provider returned a refund without a resource ID.",
                })
            }
            await this.refunds.recordRefundResult(operation.id, result)
            const updated = await this.refunds.getRefundOperation(operation.id)
            if (updated.status === "review") {
                throw createError({
                    statusCode: 409,
                    statusMessage: "The refund requires administrator review.",
                })
            }
            return updated
        }
        catch (error) {
            if (error instanceof PaymentOperationError
                && error.outcome === "definitive"
                && !operation.providerResourceId) {
                await this.refunds.recordRefundResult(operation.id, { status: "failed" })
                const failed = await this.refunds.getRefundOperation(operation.id)
                if (failed.status === "review") {
                    throw createError({
                        statusCode: 409,
                        statusMessage: "The refund requires administrator review.",
                    })
                }
                return failed
            }

            await this.refunds.markRefundUncertain(operation.id)
            if (error instanceof PaymentOperationError) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The refund outcome could not be verified; the reserved tokens remain held for review.",
                })
            }
            throw error
        }
    }

    async processRefundConfirmation(confirmation: PaymentConfirmation): Promise<boolean> {
        const resource = confirmation.resource
        if (resource?.type !== "payment_adjustment" || resource.kind !== "refund" || !resource.operationId) {
            return false
        }

        await this.refunds.recordRefundResult(resource.operationId, {
            providerResourceId: resource.id,
            status: resource.status,
            failureReason: resource.failureReason,
        }, confirmation.event.id)
        return true
    }

    async cancelMembership(subscriptionId: string, actorId: string): Promise<PaymentAdjustmentActionReview> {
        let operation = await this.cancellations.startCancellation(subscriptionId, actorId)
        if (operation.status === "completed") return operation
        if (operation.status === "review" || operation.status === "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "This membership cancellation requires administrator review.",
            })
        }

        let cancelAtPeriodEnd = operation.cancelAtPeriodEnd !== false
        if (!cancelAtPeriodEnd && operation.refundTargetId) {
            let refund: PaymentAdjustmentActionReview
            try {
                refund = await this.refund(operation.refundTargetId, actorId)
            }
            catch (error) {
                if (!isError(error) || (error.statusCode !== 409 && error.statusCode !== 502)) throw error
                await this.cancellations.markCancellationUncertain(operation.id)
                throw createError({
                    statusCode: 502,
                    statusMessage: "The invoice refund outcome could not be verified; membership cancellation requires review.",
                })
            }

            if (refund.status === "failed" || refund.status === "canceled") {
                cancelAtPeriodEnd = true
            }
            else if (refund.status !== "completed") {
                await this.cancellations.markCancellationUncertain(operation.id)
                throw createError({
                    statusCode: 502,
                    statusMessage: "The invoice refund outcome is pending; membership cancellation requires review.",
                })
            }
        }

        if (cancelAtPeriodEnd !== operation.cancelAtPeriodEnd) {
            await this.cancellations.setCancellationTiming(operation.id, cancelAtPeriodEnd)
            operation = { ...operation, cancelAtPeriodEnd }
        }

        let result: PaymentCancellationResult
        try {
            result = await this.cancelSubscription({
                providerSubscriptionId: operation.providerSubscriptionId,
                cancelAtPeriodEnd,
                operationId: operation.id,
            })
        }
        catch (error) {
            if (error instanceof PaymentOperationError && error.outcome === "definitive") {
                await this.cancellations.markCancellationFailed(operation.id)
            }
            else {
                await this.cancellations.markCancellationUncertain(operation.id)
            }
            throw createError({
                statusCode: 502,
                statusMessage: "The membership cancellation outcome could not be verified.",
            })
        }

        if (cancelAtPeriodEnd) {
            await this.subscriptions.cancelLater(operation.target, true)
        }
        else {
            await this.subscriptions.cancel(operation.target, false, new Date())
        }
        await this.cancellations.confirmCancellation(
            operation.id,
            result.providerSubscriptionId,
            cancelAtPeriodEnd,
        )
        return {
            ...operation,
            status: "completed",
            cancelAtPeriodEnd,
            providerResourceId: result.providerSubscriptionId,
        }
    }

    async processProviderConfirmation(confirmation: PaymentConfirmation, checkout?: Checkout): Promise<void> {
        const resource = confirmation.resource
        if (resource?.type !== "payment_adjustment") return
        if (resource.kind === "refund" && (resource.operationId || resource.status !== "succeeded")) return

        const invoiceId = resource.invoiceId
            ? await this.subscriptions.getInvoiceId(resource.invoiceId)
            : undefined
        if (resource.kind === "dispute") {
            const targetId = resource.invoiceId
                ? invoiceId
                : resource.providerSessionId && checkout?.mode === "payment" && checkout.provider.sessionId === resource.providerSessionId
                    ? checkout.id
                    : undefined
            if (targetId) await this.reconcileDisputedRefund(targetId, confirmation.event.id)
        }

        if (resource.invoiceId) {
            if (invoiceId) {
                await this.adjustments.recordInvoiceAdjustment(invoiceId, confirmation.event, resource)
            }
            return
        }

        if (checkout?.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.product)) {
            await this.adjustments.recordCheckoutAdjustment(checkout.id, confirmation.event, resource)
        }
    }

    private async reconcileDisputedRefund(targetId: string, eventId: string): Promise<void> {
        const operation = await this.refunds.getUnresolvedRefundForTarget(targetId)
        if (!operation) return

        try {
            const result = await this.reconcileRefund({
                operationId: operation.id,
                amount: operation.amount,
                currency: operation.currency,
                providerSessionId: operation.providerSessionId,
                providerInvoiceId: operation.providerInvoiceId,
                providerResourceId: operation.providerResourceId,
            })
            if (!result?.providerResourceId) {
                await this.refunds.markRefundUncertain(operation.id, eventId)
                return
            }

            await this.refunds.recordRefundResult(operation.id, result, eventId)
        }
        catch (error) {
            if (!(error instanceof PaymentOperationError)) throw error
            await this.refunds.markRefundUncertain(operation.id, eventId)
        }
    }

    async reconcileProviderInvoice(providerInvoiceId: string): Promise<void> {
        const events = await this.events.getInvoiceAdjustments(providerInvoiceId)
        for (const stored of events) {
            if (stored.resource?.type !== "payment_adjustment") continue
            await this.processProviderConfirmation({
                event: stored.event,
                resource: stored.resource,
            })
        }
    }

    async reconcileProviderCheckout(checkout: Checkout): Promise<void> {
        if (checkout.mode !== "payment") return
        const events = await this.events.getCheckoutAdjustments(checkout.id)
        for (const stored of events) {
            if (stored.resource?.type !== "payment_adjustment") continue
            await this.adjustments.recordCheckoutAdjustment(
                checkout.id,
                stored.event,
                stored.resource,
            )
        }
    }

    async processSubscriptionConfirmation(confirmation: PaymentConfirmation, matchedCheckout?: Checkout): Promise<void> {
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

            const checkout = matchedCheckout ?? await this.findSubscriptionCheckout(resource.checkoutId, resource.subscriptionId)
            if (!checkout) return

            await this.linkSubscription(checkout.id, resource.subscriptionId)
            return
        }

        if (resource.type === "invoice") {
            if (confirmation.action?.type !== "invoice.updated" || !resource.subscriptionId) return
            await this.processSubscriptionInvoice(resource)
            return
        }

        const action = confirmation.action
        if ((action?.type === "subscription.changed" || action?.type === "subscription.ended") && resource.type === "subscription") {
            await this.processSubscription(action, resource)
        }
    }

    private async processSubscriptionInvoice(resource: Extract<PaymentResource, { type: "invoice" }>): Promise<void> {
        const providerSubscriptionId = resource.subscriptionId
        if (!providerSubscriptionId) return

        const checkout = await this.findSubscriptionCheckout(resource.checkoutId, providerSubscriptionId)
        if (!checkout) return

        const stipend = PaymentService.getTokenStipend(checkout.items)
        const subscriptionId = await this.linkSubscription(checkout.id, providerSubscriptionId)
        const storedInvoiceStatus = await this.subscriptions.recordInvoiceReceipt(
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

        const result = await this.subscriptions.awardSubscriptionBenefits(subscriptionId, resource.id, stipend)
        await this.subscriptions.updateSubscriptionPeriod(subscriptionId, resource.id)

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
        const checkout = await this.findSubscriptionCheckout(resource.checkoutId, resource.id)
        if (!checkout) return

        const subscriptionId = await this.linkSubscription(checkout.id, resource.id)
        if (action.type === "subscription.ended") {
            await this.subscriptions.cancel(
                subscriptionId,
                resource.cancelAtPeriodEnd,
                action.occurredAt,
            )
            return
        }

        await this.subscriptions.cancelLater(subscriptionId, resource.cancelAtPeriodEnd)
    }

    private async linkSubscription(checkoutId: string, providerSubscriptionId: string): Promise<string> {
        await this.subscriptions.storeProviderSubscriptionId(checkoutId, providerSubscriptionId)

        const existingSubscription = await this.subscriptions.getSubscriptionForCheckout(checkoutId)
        if (existingSubscription) return existingSubscription

        try {
            return await this.subscriptions.createSubscriptionForCheckout(checkoutId)
        }
        catch (error) {
            if (!isError(error) || error.statusCode !== 409) throw error

            const concurrentSubscription = await this.subscriptions.getSubscriptionForCheckout(checkoutId)
            if (concurrentSubscription) return concurrentSubscription
            throw error
        }
    }

    private async findSubscriptionCheckout(checkoutId?: string, providerSubscriptionId?: string) {
        const checkout = await this.subscriptions.findCheckout(checkoutId, providerSubscriptionId)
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

        await this.checkouts.markCheckoutExpired(checkout.id)
        return { status: "expired", mode: checkout.mode }
    }

    async resumeCheckoutForUser(userId: string, checkoutId: string, mode?: CheckoutMode): Promise<CheckoutResult> {
        const checkout = await this.checkouts.getUserCheckout(userId, checkoutId)
        if (mode !== undefined && checkout.mode !== mode) {
            throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
        }
        return await this.resumeCheckout(checkout)
    }

    async retryCheckout(userId: string, checkoutId: string, mode?: CheckoutMode): Promise<CheckoutResult> {
        const checkout = await this.checkouts.getUserCheckout(userId, checkoutId)
        if (mode !== undefined && checkout.mode !== mode) {
            throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
        }

        if (mode === "payment") {
            const request = await this.products.prepareRetryCheckout(userId, checkout)
            const newSession = await this.createProductCheckout(request)
            return { status: "redirect", mode: checkout.mode, url: newSession.url }
        }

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
        const checkout = await this.checkouts.getCheckoutByProvider(confirmation.providerSessionId)

        let duplicate: boolean
        if (checkout && confirmation.status === "complete") {
            if (confirmation.resource?.type !== "checkout_session" || confirmation.resource.mode !== checkout.mode) {
                throw createError({
                    statusCode: 502,
                    statusMessage: "The payment provider returned a Checkout Session with a mismatched mode.",
                })
            }
            duplicate = await this.checkouts.completeCheckout(confirmation, checkout)
        }
        else if (checkout && confirmation.status === "expired") {
            duplicate = await this.checkouts.expireCheckout(confirmation, checkout.id)
        }
        else {
            duplicate = await this.events.recordPaymentEvent(confirmation, checkout?.id)
        }

        return {
            confirmation,
            checkout,
            duplicate,
        }
    }

    async processWebhook(rawBody: Buffer, signature: string): Promise<PaymentReceipt> {
        const receipt = await this.confirmPayment(rawBody, signature)
        const { confirmation, checkout } = receipt

        await this.processSubscriptionConfirmation(confirmation, checkout)

        const operationHandled = await this.processRefundConfirmation(confirmation)
        if (!operationHandled) {
            await this.processProviderConfirmation(confirmation, checkout)
        }

        if (confirmation.resource?.type === "invoice") {
            await this.reconcileProviderInvoice(confirmation.resource.id)
        }

        if (confirmation.status === "complete" && checkout?.mode === "payment") {
            await this.reconcileProviderCheckout(checkout)
            await this.products.fulfillCheckout(checkout)
        }

        return receipt
    }

    private async createProviderCheckout(checkout: Checkout): Promise<PaymentSession> {
        try {
            const session = await this.provider.startPayment(checkout)
            await this.checkouts.openCheckout(checkout.id, session.id)
            return session
        }
        catch (error) {
            await this.checkouts.failCheckout(checkout.id)
            throw error
        }
    }
}
