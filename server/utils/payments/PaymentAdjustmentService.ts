import { createError, isError } from "h3"
import { PaymentOperationError } from "../../../shared/types/payments"
import type {
    Checkout,
    PaymentAdjustmentActionReview,
    PaymentCancellationResult,
    PaymentConfirmation,
    PaymentProviderConfig,
} from "@@/shared/types/payments"
import { CancellationManager } from "./CancellationManager"
import { PaymentAdjustmentManager } from "./PaymentAdjustmentManager"
import { PaymentService } from "./PaymentService"
import { RefundManager } from "./RefundManager"
import { SubscriptionService } from "./SubscriptionService"

export class PaymentAdjustmentService {
    private readonly refunds: RefundManager
    private readonly payments: PaymentService
    private readonly adjustments: PaymentAdjustmentManager
    private readonly cancellations: CancellationManager
    private readonly subscriptions: SubscriptionService

    constructor(config: PaymentProviderConfig) {
        this.refunds = new RefundManager(config)
        this.payments = new PaymentService(config)
        this.adjustments = new PaymentAdjustmentManager(config)
        this.cancellations = new CancellationManager(config)
        this.subscriptions = new SubscriptionService(config)
    }

    async refund(targetId: string, actorId: string, admin = false): Promise<PaymentAdjustmentActionReview> {
        const operation = await this.refunds.reserveRefund(targetId, actorId, admin)
        if (operation.status === "completed" || operation.status === "failed") return operation
        if (operation.status === "review") {
            throw createError({
                statusCode: 409,
                statusMessage: "This refund has an uncertain provider outcome and requires administrator review.",
            })
        }

        if (!this.payments.canRetryPaymentOperation(operation.createdAt)) {
            await this.refunds.markRefundUncertain(operation.id)
            throw createError({
                statusCode: 409,
                statusMessage: "The refund idempotency window has passed; administrator reconciliation is required.",
            })
        }

        if (!operation.providerSessionId && !operation.providerInvoiceId) {
            await this.refunds.markRefundUncertain(operation.id)
            throw createError({
                statusCode: 500,
                statusMessage: "The refund operation has no stored provider payment reference.",
            })
        }

        try {
            const result = await this.payments.refundPayment({
                operationId: operation.id,
                amount: operation.amount,
                currency: operation.currency,
                providerSessionId: operation.providerSessionId,
                providerInvoiceId: operation.providerInvoiceId,
            })
            if (result.status !== "failed" && !result.providerResourceId) {
                await this.refunds.markRefundUncertain(operation.id)
                throw createError({
                    statusCode: 502,
                    statusMessage: "The provider returned a refund without a resource ID.",
                })
            }
            await this.refunds.recordRefundResult(operation.id, result)
        }
        catch (error) {
            if (error instanceof PaymentOperationError
                && error.outcome === "definitive"
                && !operation.providerResourceId) {
                await this.refunds.recordRefundResult(operation.id, { status: "failed" })
                return await this.refunds.getRefundOperation(operation.id)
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

        return await this.refunds.getRefundOperation(operation.id)
    }

    async processRefundConfirmation(confirmation: PaymentConfirmation): Promise<boolean> {
        const resource = confirmation.resource
        if (resource?.type !== "payment_adjustment" || resource.kind !== "refund" || !resource.operationId) {
            return false
        }

        await this.refunds.recordRefundResult(resource.operationId, {
            providerResourceId: resource.id,
            status: resource.status,
        }, confirmation.event.id)
        return true
    }

    async cancelMembership(subscriptionId: string, actorId: string): Promise<PaymentAdjustmentActionReview> {
        let operation = await this.cancellations.beginMembershipCancellation(subscriptionId, actorId)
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

            if (refund.status === "failed") {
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
            result = await this.payments.cancelSubscription({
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

        await this.subscriptions.applyVerifiedCancellation(operation.target, cancelAtPeriodEnd)
        await this.cancellations.recordCancellationResult(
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

        if (resource.invoiceId) {
            const invoiceId = await this.adjustments.getInvoiceId(resource.invoiceId)
            if (invoiceId) {
                await this.adjustments.recordInvoiceAdjustment(invoiceId, confirmation.event, resource)
            }
            return
        }

        if (checkout?.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.product)) {
            await this.adjustments.recordCheckoutAdjustment(checkout.id, confirmation.event, resource)
        }
    }

    async reconcileProviderInvoice(providerInvoiceId: string): Promise<void> {
        const events = await this.adjustments.getEventsForInvoice(providerInvoiceId)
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
        const events = await this.adjustments.getEventsForCheckout(checkout.id)
        for (const stored of events) {
            if (stored.resource?.type !== "payment_adjustment") continue
            await this.adjustments.recordCheckoutAdjustment(
                checkout.id,
                stored.event,
                stored.resource,
            )
        }
    }
}
