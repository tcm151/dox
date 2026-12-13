import { createError, isError } from "h3"
import type { NitroRuntimeConfig } from "nitropack/types"
import { PaymentOperationError } from "../../../shared/types/payments"
import type { Checkout, PaymentSession, PaymentAction, PaymentCancellationRequest, PaymentCancellationResult, PaymentConfirmation, PaymentProvider, PaymentRefundRequest, PaymentRefundResult, PaymentResource, SubscriptionInterval } from "@@/shared/types/payments"
import type { CartItem, CheckoutCancellationResult, CheckoutResult, CreateProductCheckoutRequest, CreateSubscriptionCheckoutRequest, PaymentAdjustmentReview, PaymentOperationResolution, PaymentRecovery, ProviderAdjustmentReview } from "@@/shared/types/requests"
import { getPaymentNow } from "../../../shared/utils/paymentClock"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { CancellationManager } from "./CancellationManager"
import { CheckoutManager } from "./CheckoutManager"
import { PaymentEventManager } from "./PaymentEventManager"
import { RefundManager } from "./RefundManager"
import { StripePaymentProvider } from "./StripePaymentProvider"
import { ProductManager } from "./ProductManager"
import { SubscriptionManager } from "./SubscriptionManager"
import { NotificationManager } from "../repos/NotificationManager"

interface PaymentReceipt {
    duplicate: boolean
    confirmation: PaymentConfirmation
    checkout: Checkout | undefined
}

type PaymentServiceRuntimeConfig = Pick<NitroRuntimeConfig, "payments" | "stripe" | "public">

interface PaymentEventLinks {
    subscriptionId?: string
    invoiceId?: string
}

type MembershipCancellation = Awaited<ReturnType<CancellationManager["startCancellation"]>>

const stipendAmounts: Record<SubscriptionInterval, number> = {
    week: 236,
    month: 1_024,
    year: 12_288,
}

export class PaymentService {
    private readonly provider: PaymentProvider
    private readonly currency: string
    private readonly checkouts: CheckoutManager
    private readonly events: PaymentEventManager
    private readonly refunds: RefundManager
    private readonly cancellations: CancellationManager
    private readonly subscriptions: SubscriptionManager
    private readonly now: Date

    constructor(provider: PaymentProvider, options: { currency: string, now?: Date }) {
        this.provider = provider
        this.currency = options.currency
        this.now = options.now ?? new Date()
        this.checkouts = new CheckoutManager()
        this.events = new PaymentEventManager()
        this.refunds = new RefundManager(options.currency, this.now)
        this.subscriptions = new SubscriptionManager()
        this.cancellations = new CancellationManager(options.currency)
    }

    static fromRuntimeConfig(config: PaymentServiceRuntimeConfig): PaymentService {
        PaymentService.getConfiguredProviderId(config)

        return new PaymentService(new StripePaymentProvider({
            secretKey: config.stripe.secretKey,
            webhookSecret: config.stripe.webhookSecret,
            publicBaseUrl: config.public.baseUrl,
        }), {
            currency: config.payments.currency,
            now: getPaymentNow(config.public.paymentTestClock),
        })
    }

    static fromCheckoutRuntimeConfig(config: PaymentServiceRuntimeConfig): PaymentService {
        PaymentService.assertCheckoutReady(config)
        return PaymentService.fromRuntimeConfig(config)
    }

    static assertCheckoutReady(config: PaymentServiceRuntimeConfig): void {
        PaymentService.getConfiguredProviderId(config)
        StripePaymentProvider.assertCheckoutReady({
            secretKey: config.stripe.secretKey,
            webhookSecret: config.stripe.webhookSecret,
            publicBaseUrl: config.public.baseUrl,
        })
        PaymentService.normalizePaymentCurrency(config.payments.currency)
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

    static async cleanupExpiredSubscriptions(now = new Date()): Promise<void> {
        await new SubscriptionManager()
            .cleanupExpired(now)
    }

    static async retryPendingTokenCredits(): Promise<void> {
        const checkouts = await new CheckoutManager().getPendingTokenPurchaseCheckouts()
        for (const checkout of checkouts) {
            await ProductManager.fulfillTokenCheckout(checkout)
        }
    }

    async listPaymentOperationsUnderReview(): Promise<PaymentRecovery[]> {
        const [refunds, cancellations] = await Promise.all([
            RefundManager.listRecoveryReviews(),
            CancellationManager.listRecoveryReviews(),
        ])

        return [...refunds, ...cancellations]
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .map(({ recovery }) => recovery)
    }

    async listProviderAdjustmentReviews(): Promise<ProviderAdjustmentReview[]> {
        return await this.refunds.listProviderAdjustmentReviews()
    }

    async resolveProviderAdjustmentWithoutDebit(adjustmentId: string, actorId: string): Promise<void> {
        await this.refunds.resolveWithoutTokenDebit(adjustmentId, actorId)
    }

    async debitProviderAdjustmentTokenCredit(adjustmentId: string, actorId: string): Promise<void> {
        await this.refunds.debitFullTokenCredit(adjustmentId, actorId)
    }

    async resolveRecovery(
        operationId: string,
        actorId: string,
        outcome: PaymentOperationResolution,
        providerResourceId?: string,
    ): Promise<void> {
        const operation = await this.getOperationKind(operationId)

        if (operation === null) {
            throw createError({ statusCode: 404, statusMessage: "Payment operation not found." })
        }

        if (operation === "voluntary_refund") {
            const refund = await this.refunds.resolveReview(operationId, actorId, outcome, providerResourceId)
            if (refund.targetType === "subscriptionInvoice" && refund.status === "completed" && refund.cancelMembershipOnSuccess) {
                if (!refund.refundActorId) {
                    throw createError({
                        statusCode: 500,
                        statusMessage: "The completed invoice refund has no recorded actor for membership cancellation.",
                    })
                }
                await this.cancelMembershipAfterRefund(
                    refund,
                    refund.refundActorId,
                    refund.refundActorId !== refund.owner.id,
                )
            }
            if (refund.targetType === "subscriptionInvoice" && (refund.status === "failed" || refund.status === "canceled")) {
                await this.cancellations.schedulePeriodEndAfterRefundFailure(refund.target, actorId)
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
            await this.cancellations.resolveAdminCancellation(operationId, actorId, outcome)
            return
        }

        throw createError({ statusCode: 404, statusMessage: "Local payment operation not found." })
    }

    private async getOperationKind(operationId: string): Promise<string | null> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT VALUE kind
                FROM ONLY paymentAdjustment
                WHERE id = $operation;
            `)
            .addRecord("operation", operationId)
            .queryValue<string | null>()
    }

    private static getConfiguredProviderId(config: PaymentServiceRuntimeConfig): string {
        const providerId = config.payments.provider.trim()
        if (!providerId) {
            throw createError({
                statusCode: 503,
                statusMessage: "A payment provider must be configured.",
            })
        }
        if (providerId !== "stripe") {
            throw createError({
                statusCode: 503,
                statusMessage: "The configured payment provider is not supported.",
            })
        }
        return providerId
    }

    static normalizePaymentCurrency(configuredCurrency: string): string {
        if (typeof configuredCurrency !== "string" || !/^[a-z]{3}$/i.test(configuredCurrency)) {
            throw createError({
                statusCode: 503,
                statusMessage: "The configured payment currency must be a three-letter currency code.",
            })
        }

        const currency = configuredCurrency.toUpperCase()
        if (!Intl.supportedValuesOf("currency").includes(currency)) {
            throw createError({
                statusCode: 503,
                statusMessage: "The configured payment currency must be a supported currency code.",
            })
        }

        let fractionDigits: number | undefined
        try {
            fractionDigits = new Intl.NumberFormat("en-US", {
                style: "currency",
                currency,
            }).resolvedOptions().maximumFractionDigits
        }
        catch (error) {
            if (!(error instanceof RangeError)) throw error
            throw createError({
                statusCode: 503,
                statusMessage: "The configured payment currency must be a supported currency code.",
            })
        }

        if (fractionDigits !== 2) {
            throw createError({
                statusCode: 503,
                statusMessage: "The configured payment currency must use two decimal places.",
            })
        }

        return currency.toLowerCase()
    }

    async createTokenCheckout(userId: string, items: CartItem[]): Promise<PaymentSession> {
        const request = {
            ...await ProductManager.prepareTokenCheckout(userId, items),
            currency: this.currency,
        }
        return await this.createProductCheckoutSession(request)
    }

    async createMembershipCheckout(userId: string, productId: string): Promise<PaymentSession> {
        const request = {
            ...await this.subscriptions.prepareMembershipCheckout(userId, productId),
            currency: this.currency,
        }
        return await this.createSubscriptionCheckoutSession(request)
    }

    private async createProductCheckoutSession(request: CreateProductCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.checkouts.createProductCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    private async createSubscriptionCheckoutSession(request: CreateSubscriptionCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.checkouts.createSubscriptionCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    private async createProductRecoveryCheckoutSession(request: CreateProductCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.checkouts.createProductRecoveryCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    private async createSubscriptionRecoveryCheckoutSession(request: CreateSubscriptionCheckoutRequest): Promise<PaymentSession> {
        const checkout = await this.checkouts.createSubscriptionRecoveryCheckout(request)
        return await this.createProviderCheckout(checkout)
    }

    private static toRefundRequest(operation: Awaited<ReturnType<RefundManager["reserveRefund"]>>): PaymentRefundRequest | undefined {
        const request = {
            operationId: operation.id,
            amount: operation.amount,
            currency: operation.currency,
            providerResourceId: operation.providerResourceId,
        }

        if (operation.targetType === "checkout") {
            if (!operation.providerSessionId) return undefined
            return { ...request, providerSessionId: operation.providerSessionId }
        }

        if (!operation.providerInvoiceId) return undefined
        return { ...request, providerInvoiceId: operation.providerInvoiceId }
    }

    private static getStatusCode(error: unknown): number | undefined {
        if (isError(error)) return error.statusCode
        if (error instanceof Error && "statusCode" in error && typeof error.statusCode === "number") {
            return error.statusCode
        }
    }

    async refund(targetId: string, actorId: string, admin = false): Promise<Extract<PaymentAdjustmentReview, { kind: "voluntary_refund" }>> {
        const operation = await this.requestRefund(targetId, actorId, admin, true)
        if (operation.targetType === "subscriptionInvoice" && operation.status === "completed") {
            if (!operation.refundActorId) {
                throw createError({
                    statusCode: 500,
                    statusMessage: "The completed invoice refund has no recorded actor for membership cancellation.",
                })
            }
            await this.cancelMembershipAfterRefund(
                operation,
                operation.refundActorId,
                operation.refundActorId !== operation.owner.id,
            )
        }
        return operation
    }

    private async requestRefund(targetId: string, actorId: string, admin: boolean, cancelMembershipOnSuccess: boolean): Promise<Awaited<ReturnType<RefundManager["reserveRefund"]>>> {
        const operation = await this.refunds.reserveRefund(targetId, actorId, admin, cancelMembershipOnSuccess)
        if (operation.status === "completed" || operation.status === "failed" || operation.status === "canceled") return operation
        if (operation.status === "review" && operation.reason !== undefined) {
            throw createError({
                statusCode: 409,
                statusMessage: "This refund has a provider conflict or wallet issue and requires administrator review.",
            })
        }

        const request = PaymentService.toRefundRequest(operation)
        if (!request) {
            await this.refunds.markRefundUncertain(operation.id)
            throw createError({
                statusCode: 500,
                statusMessage: "The refund operation has no stored provider payment reference.",
            })
        }

        if (!this.provider.canRetryPaymentOperation(operation.createdAt)) {
            await this.refunds.markRefundUncertain(operation.id)

            let result: PaymentRefundResult | undefined
            try {
                result = await this.provider.reconcileRefund(request)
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
            const result = await this.provider.refundPayment(request)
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

        const operation = await this.refunds.getRefundOperation(resource.operationId)
        if (operation.targetType === "subscriptionInvoice"
            && operation.status === "completed"
            && operation.cancelMembershipOnSuccess) {
            if (!operation.refundActorId) {
                throw createError({
                    statusCode: 500,
                    statusMessage: "The completed invoice refund has no recorded actor for membership cancellation.",
                })
            }
            await this.cancelMembershipAfterRefund(
                operation,
                operation.refundActorId,
                operation.refundActorId !== operation.owner.id,
            )
        }
        return true
    }

    private async cancelMembershipAfterRefund(
        refund: Extract<Awaited<ReturnType<RefundManager["getRefundOperation"]>>, { targetType: "subscriptionInvoice" }>,
        actorId: string,
        admin: boolean,
    ): Promise<void> {
        if (refund.subscriptionStatus === "canceled") return

        let cancellation: Extract<PaymentAdjustmentReview, { kind: "membership_cancellation" }>
        try {
            const operation = await this.cancellations.startCancellationAfterRefund(refund.subscriptionId, refund.target, actorId, admin)
            cancellation = await this.completeCancellation(operation)
        }
        catch (error) {
            if (PaymentService.getStatusCode(error) === undefined) throw error
            throw createError({
                statusCode: 502,
                statusMessage: "The invoice refund completed, but membership cancellation could not be verified. Review the membership cancellation status before retrying.",
            })
        }

        if (cancellation.cancelAtPeriodEnd) {
            throw createError({
                statusCode: 502,
                statusMessage: "The invoice refund completed, but membership cancellation remains scheduled for the end of the paid period.",
            })
        }
    }

    async cancelMembership(subscriptionId: string, actorId: string, admin = false): Promise<Extract<PaymentAdjustmentReview, { kind: "membership_cancellation" }>> {
        const operation = await this.cancellations.startCancellation(subscriptionId, actorId, admin)
        return await this.completeCancellation(operation)
    }

    private async completeCancellation(operation: MembershipCancellation): Promise<Extract<PaymentAdjustmentReview, { kind: "membership_cancellation" }>> {
        if (operation.status === "completed") return operation
        if (operation.status === "review" || operation.status === "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "This membership cancellation requires administrator review.",
            })
        }

        let cancelAtPeriodEnd = operation.cancelAtPeriodEnd !== false
        if (!cancelAtPeriodEnd) {
            const refund = operation.refundTargetId
                ? await this.refunds.getRefundOperationForTarget(operation.refundTargetId)
                : undefined
            const unresolvedRefund = refund?.status === "pending"
                || (refund?.status === "review" && (
                    refund.reason !== "insufficient_balance"
                    || (refund.providerResourceId !== undefined && refund.providerResourceId !== null)
                ))
            if (unresolvedRefund) {
                await this.cancellations.markCancellationUncertain(operation.id)
                throw createError({
                    statusCode: 502,
                    statusMessage: "The invoice refund outcome is unresolved; membership cancellation requires review.",
                })
            }
            if (refund?.status !== "completed") cancelAtPeriodEnd = true
        }

        if (cancelAtPeriodEnd !== operation.cancelAtPeriodEnd) {
            await this.cancellations.setCancellationTiming(operation.id, cancelAtPeriodEnd)
            operation = { ...operation, cancelAtPeriodEnd }
        }

        let result: PaymentCancellationResult
        try {
            result = await this.provider.cancelSubscription({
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

        await this.cancellations.completeProviderCancellation(
            operation.id,
            operation.target,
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

    async processProviderConfirmation(confirmation: PaymentConfirmation, checkout?: Checkout, linkedInvoiceId?: string): Promise<void> {
        const resource = confirmation.resource
        if (resource?.type !== "payment_adjustment") return
        if (resource.kind === "refund" && (resource.operationId || resource.status !== "succeeded")) return

        const invoiceId = linkedInvoiceId ?? (resource.invoiceId
            ? await this.subscriptions.getInvoiceId(resource.invoiceId)
            : undefined)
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
                await this.refunds.recordInvoiceAdjustment(invoiceId, confirmation.event, resource)
            }
            return
        }

        if (checkout?.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.product)) {
            await this.refunds.recordCheckoutAdjustment(checkout.id, confirmation.event, resource)
        }
    }

    private async reconcileDisputedRefund(targetId: string, eventId: string): Promise<void> {
        const operation = await this.refunds.getUnresolvedRefundForTarget(targetId)
        if (!operation) return

        const request = PaymentService.toRefundRequest(operation)
        if (!request) {
            await this.refunds.markRefundUncertain(operation.id, eventId)
            return
        }

        try {
            const result = await this.provider.reconcileRefund(request)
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
        const invoiceId = await this.subscriptions.getInvoiceId(providerInvoiceId)
        if (!invoiceId) return

        const events = await this.events.getInvoiceAdjustments(providerInvoiceId, invoiceId)
        for (const stored of events) {
            if (stored.resource?.type !== "payment_adjustment") continue
            await this.events.linkEventRecords(stored.event.id, { invoiceId })
            await this.processProviderConfirmation({
                event: stored.event,
                resource: stored.resource,
            }, undefined, invoiceId)
        }
    }

    async reconcileProviderCheckout(checkout: Checkout): Promise<void> {
        if (checkout.mode !== "payment") return
        const events = await this.events.getCheckoutAdjustments(checkout.id)
        for (const stored of events) {
            if (stored.resource?.type !== "payment_adjustment") continue
            await this.refunds.recordCheckoutAdjustment(
                checkout.id,
                stored.event,
                stored.resource,
            )
        }
    }

    async processSubscriptionConfirmation(confirmation: PaymentConfirmation, matchedCheckout?: Checkout): Promise<PaymentEventLinks | undefined> {
        const resource = confirmation.resource
        if (!resource) return undefined

        if (resource.type === "checkout_session") {
            if (resource.mode !== "subscription" || confirmation.status !== "complete") return undefined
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
            if (!checkout) return undefined

            const subscriptionId = await this.linkSubscription(checkout.id, resource.subscriptionId)
            return { subscriptionId }
        }

        if (resource.type === "invoice") {
            if (confirmation.action?.type !== "invoice.updated" || !resource.subscriptionId) return undefined
            return await this.processSubscriptionInvoice(resource)
        }

        const action = confirmation.action
        if ((action?.type === "subscription.changed" || action?.type === "subscription.ended") && resource.type === "subscription") {
            const subscriptionId = await this.processSubscription(action, resource)
            return subscriptionId ? { subscriptionId } : undefined
        }
        return undefined
    }

    private async processSubscriptionInvoice(resource: Extract<PaymentResource, { type: "invoice" }>): Promise<PaymentEventLinks | undefined> {
        const providerSubscriptionId = resource.subscriptionId
        if (!providerSubscriptionId) return undefined

        const checkout = await this.findSubscriptionCheckout(resource.checkoutId, providerSubscriptionId)
        if (!checkout) return undefined

        const stipend = PaymentService.getTokenStipend(checkout.items)
        const subscriptionId = await this.linkSubscription(checkout.id, providerSubscriptionId)
        const storedInvoice = await this.subscriptions.recordInvoiceReceipt(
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
        if (storedInvoice.status !== "paid") return { subscriptionId, invoiceId: storedInvoice.id }

        const result = await this.subscriptions.awardSubscriptionBenefits(subscriptionId, resource.id, stipend)
        await this.subscriptions.updateSubscriptionPeriod(subscriptionId, resource.id, this.now)

        if (result.created && result.status === "skipped") {
            let message: string
            switch (result.reason) {
                case "token_use_disabled":
                    message = `Your ${result.tokens.toLocaleString("en-CA")}-token membership stipend was skipped because token use is disabled. This stipend was not queued.`
                    break
                case "wallet_capacity":
                    message = `Your ${result.tokens.toLocaleString("en-CA")}-token membership stipend was skipped because it would exceed the ${tokenBalanceLimit.toLocaleString("en-CA")}-token wallet limit. This stipend was not queued.`
                    break
                default:
                    throw new Error("Skipped membership stipend has no supported reason.")
            }
            await NotificationManager.send({
                actor: null,
                recipient: result.userId,
                context: result.userId,
                title: "Membership token stipend skipped",
                message,
            })
        }
        return { subscriptionId, invoiceId: storedInvoice.id }
    }

    private async processSubscription(
        action: Extract<PaymentAction, { type: "subscription.changed" | "subscription.ended" }>,
        resource: Extract<PaymentResource, { type: "subscription" }>,
    ): Promise<string | undefined> {
        const checkout = await this.findSubscriptionCheckout(resource.checkoutId, resource.id)
        if (!checkout) return undefined

        const subscriptionId = await this.linkSubscription(checkout.id, resource.id)
        if (action.type === "subscription.ended") {
            await this.cancellations.applyProviderCancellation(
                subscriptionId,
                resource.cancelAtPeriodEnd,
                action.occurredAt,
            )
            return subscriptionId
        }

        await this.cancellations.applyProviderCancellationTiming(subscriptionId, resource.cancelAtPeriodEnd)
        return subscriptionId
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

    async getCheckoutDiagnostic(checkoutId: string) {
        const checkout = await this.checkouts.getCheckoutById(checkoutId)
        const localSubscriptionId = checkout.mode === "subscription"
            ? await this.subscriptions.getSubscriptionForCheckout(checkout.id)
            : undefined
        const sessionId = checkout.provider.sessionId
        const local = {
            checkoutId: checkout.id,
            checkoutStatus: checkout.status,
            mode: checkout.mode,
            total: checkout.total,
            currency: checkout.currency,
            providerSessionId: sessionId,
            localSubscriptionExists: checkout.mode === "subscription"
                ? localSubscriptionId !== undefined
                : undefined,
        }

        if (!sessionId) {
            return {
                local,
                provider: null,
                finding: "no_provider_session" as const,
                nextAction: "review_checkout_record" as const,
            }
        }

        const paymentProvider = this.provider
        if (!paymentProvider.inspectCheckoutSession) {
            throw createError({
                statusCode: 501,
                statusMessage: "The configured payment provider does not support Checkout diagnostics.",
            })
        }

        const session = await paymentProvider.inspectCheckoutSession(checkout)
        const providerSession = {
            sessionId: session.id,
            mode: session.mode,
            status: session.status,
            paid: session.paid,
            amountTotal: session.amountTotal,
            currency: session.currency,
            checkoutId: session.checkoutId,
            subscriptionId: session.subscriptionId,
        }

        let finding:
            | "provider_session_mismatch"
            | "paid_checkout_waiting_for_signed_event"
            | "expired_checkout_waiting_for_signed_event"
            | "provider_session_complete_unpaid"
            | "local_provider_state_conflict"
            | "checkout_still_open"
            | "in_sync"
        let nextAction:
            | "investigate_before_retry"
            | "resend_signed_provider_event"
            | "review_provider_state"
            | "none"
        if (!session.matchesCheckout) {
            finding = "provider_session_mismatch"
            nextAction = "investigate_before_retry"
        }
        else if (session.status === "complete" && session.paid
            && (checkout.status === "failed" || checkout.status === "expired")) {
            finding = "local_provider_state_conflict"
            nextAction = "investigate_before_retry"
        }
        else if (session.status === "complete" && session.paid
            && (checkout.status !== "complete" || (checkout.mode === "subscription" && !localSubscriptionId))) {
            finding = "paid_checkout_waiting_for_signed_event"
            nextAction = "resend_signed_provider_event"
        }
        else if (session.status === "expired" && (checkout.status === "open" || checkout.status === "creating")) {
            finding = "expired_checkout_waiting_for_signed_event"
            nextAction = "resend_signed_provider_event"
        }
        else if (session.status === "complete" && !session.paid) {
            finding = "provider_session_complete_unpaid"
            nextAction = "review_provider_state"
        }
        else if (session.status === "expired" && checkout.status !== "expired"
            || session.status === "open" && checkout.status !== "open") {
            finding = "local_provider_state_conflict"
            nextAction = "investigate_before_retry"
        }
        else if (session.status === "open") {
            finding = "checkout_still_open"
            nextAction = "none"
        }
        else {
            finding = "in_sync"
            nextAction = "none"
        }

        return { local, provider: providerSession, finding, nextAction }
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

    async expireCheckoutForUser(userId: string, checkoutId: string): Promise<CheckoutCancellationResult> {
        const checkout = await this.checkouts.getUserCheckout(userId, checkoutId)
        if (checkout.status !== "open") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only open Checkouts can be canceled.",
            })
        }

        if (!checkout.provider.sessionId) {
            throw createError({
                statusCode: 409,
                statusMessage: "This Checkout has no provider session to cancel.",
            })
        }

        if (!this.provider.expireCheckoutSession) {
            throw createError({
                statusCode: 501,
                statusMessage: "The configured payment provider does not support Checkout expiration.",
            })
        }

        const providerStatus = await this.provider.expireCheckoutSession(checkout)
        if (providerStatus === "complete") {
            throw createError({
                statusCode: 409,
                statusMessage: "A completed Checkout cannot be canceled.",
            })
        }
        if (providerStatus !== "expired") {
            throw createError({
                statusCode: 502,
                statusMessage: "The payment provider did not confirm Checkout expiration.",
            })
        }

        return { status: "awaiting_provider_event" }
    }

    async resumeCheckoutForUser(userId: string, checkoutId: string, mode?: Checkout["mode"]): Promise<CheckoutResult> {
        const checkout = await this.checkouts.getUserCheckout(userId, checkoutId)
        if (mode !== undefined && checkout.mode !== mode) {
            throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
        }
        return await this.resumeCheckout(checkout)
    }

    async retryCheckout(userId: string, checkoutId: string, mode?: Checkout["mode"]): Promise<CheckoutResult> {
        const checkout = await this.checkouts.getUserCheckout(userId, checkoutId)
        if (mode !== undefined && checkout.mode !== mode) {
            throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
        }

        let newSession: PaymentSession
        if (mode === "payment") {
            const request = {
                ...await ProductManager.prepareTokenRetryCheckout(userId, checkout),
                currency: checkout.currency,
            }
            newSession = await this.createProductRecoveryCheckoutSession(request)
        }
        else if (checkout.mode === "subscription") {
            const request = {
                ...await this.subscriptions.prepareMembershipRetryCheckout(userId, checkout),
                currency: checkout.currency,
            }
            newSession = await this.createSubscriptionRecoveryCheckoutSession(request)
        }
        else {
            const request = {
                ...ProductManager.prepareProductCheckoutRetry(userId, checkout),
                currency: checkout.currency,
            }
            newSession = await this.createProductRecoveryCheckoutSession(request)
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

        const eventLinks = await this.processSubscriptionConfirmation(confirmation, checkout)
        const providerInvoiceId = confirmation.resource?.type === "payment_adjustment"
            ? confirmation.resource.invoiceId
            : undefined
        const invoiceId = eventLinks?.invoiceId ?? (providerInvoiceId
            ? await this.subscriptions.getInvoiceId(providerInvoiceId)
            : undefined)
        if (eventLinks?.subscriptionId || invoiceId) {
            await this.events.linkEventRecords(confirmation.event.id, {
                subscriptionId: eventLinks?.subscriptionId,
                invoiceId,
            })
        }

        const operationHandled = await this.processRefundConfirmation(confirmation)
        if (!operationHandled) {
            await this.processProviderConfirmation(confirmation, checkout, invoiceId)
        }

        if (confirmation.resource?.type === "invoice") {
            await this.reconcileProviderInvoice(confirmation.resource.id)
        }

        if (confirmation.status === "complete" && checkout?.mode === "payment") {
            await this.reconcileProviderCheckout(checkout)
            await ProductManager.fulfillTokenCheckout(checkout)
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
