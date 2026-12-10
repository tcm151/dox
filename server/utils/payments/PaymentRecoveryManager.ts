import { createError } from "h3"
import type { PaymentAdjustmentStatus, PaymentOperationRecovery } from "@@/shared/types/payments"

interface RefundRecoveryRecord {
    id: string
    target: string
    createdAt: string
    targetType: "checkout" | "subscriptionInvoice"
    owner: { name: string, tokens: number } | null
    amount: number
    currency: string
    tokenAmount: number
    tokensReserved: boolean
    providerPaymentId?: string | null
    providerResourceId?: string | null
    reason?: PaymentOperationRecovery["reason"] | null
}

interface CancellationRecoveryRecord {
    id: string
    target: string
    createdAt: string
    owner: { name: string } | null
    linkedRefundTarget?: string | null
    linkedRefundStatus?: PaymentAdjustmentStatus | null
    providerSubscriptionId?: string | null
    providerResourceId?: string | null
    reason?: PaymentOperationRecovery["reason"] | null
    cancelAtPeriodEnd?: boolean
}

export class PaymentRecoveryManager {
    async listReviews(): Promise<PaymentOperationRecovery[]> {
        const [refunds, cancellations] = await Promise.all([
            this.getRefundReviewRecords(),
            this.getCancellationReviewRecords(),
        ])

        const refundStatusByTarget = await this.getLinkedRefundStatuses(cancellations)

        return [
            ...refunds.map(operation => ({
                createdAt: operation.createdAt,
                recovery: PaymentRecoveryManager.toRefundRecovery(operation),
            })),
            ...cancellations.map(operation => ({
                createdAt: operation.createdAt,
                recovery: PaymentRecoveryManager.toCancellationRecovery(operation, refundStatusByTarget),
            })),
        ]
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .map(({ recovery }) => recovery)
    }

    async getOperationKind(operationId: string): Promise<string | null> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT VALUE kind
                FROM ONLY paymentAdjustment
                WHERE id = $operation;
            `)
            .addRecord("operation", operationId)
            .queryValue<string | null>()
    }

    private async getRefundReviewRecords(): Promise<RefundRecoveryRecord[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, target, createdAt, reason, providerResourceId,
                    record::tb(target) AS targetType,
                    IF record::tb(target) = "checkout"
                        THEN target.user.{ name, tokens }
                        ELSE target.subscription.checkout.user.{ name, tokens }
                    END AS owner,
                    IF record::tb(target) = "checkout"
                        THEN target.total
                        ELSE target.amount
                    END AS amount,
                    target.currency AS currency,
                    IF record::tb(target) = "checkout" THEN
                        math::sum(
                            target.items
                                .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                                .map(|$item| $item.fulfillment.tokens * $item.quantity)
                        ) ?? 0
                    ELSE (
                        SELECT VALUE details.tokens
                        FROM ONLY subscriptionBenefit
                        WHERE invoice = $parent.target
                        AND type = "token_stipend"
                        AND status = "applied"
                        LIMIT 1
                    ) ?? 0 END AS tokenAmount,
                    debitAppliedAt != NONE AS tokensReserved,
                    IF record::tb(target) = "checkout"
                        THEN target.provider.sessionId
                        ELSE target.provider.invoiceId
                    END AS providerPaymentId
                FROM paymentAdjustment
                WHERE kind = "voluntary_refund"
                AND status = "review"
                ORDER BY createdAt DESC;
            `)
            .queryAll<RefundRecoveryRecord>()
    }

    private async getCancellationReviewRecords(): Promise<CancellationRecoveryRecord[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, target, createdAt, reason, providerResourceId, cancelAtPeriodEnd,
                    target.checkout.user.{ name } AS owner,
                    target.checkout.provider.subscriptionId AS providerSubscriptionId,
                    (SELECT VALUE details.invoice
                        FROM ONLY paymentHistory
                        WHERE target = $parent.id
                        AND action = "membership.cancellation.requested"
                        ORDER BY time DESC
                        LIMIT 1) AS linkedRefundTarget
                FROM paymentAdjustment
                WHERE kind = "membership_cancellation"
                AND status = "review"
                ORDER BY createdAt DESC;
            `)
            .queryAll<CancellationRecoveryRecord>()
    }

    private async getLinkedRefundStatuses(
        cancellations: CancellationRecoveryRecord[],
    ): Promise<Map<string, PaymentAdjustmentStatus>> {
        const targets = cancellations
            .map(operation => operation.linkedRefundTarget)
            .filter((target): target is string => typeof target === "string")
        if (targets.length === 0) return new Map()

        const refunds = await new DatabaseQuery()
            .addSql(`
                SELECT target, status
                FROM paymentAdjustment
                WHERE kind = "voluntary_refund"
                AND target IN $targets;
            `)
            .addRecords("targets", targets)
            .queryAll<{ target: string, status: PaymentAdjustmentStatus }>()
        return new Map(refunds.map(refund => [refund.target, refund.status]))
    }

    private static toRefundRecovery(operation: RefundRecoveryRecord): PaymentOperationRecovery {
        return {
            owner: PaymentRecoveryManager.requireOwner(operation.owner),
            id: operation.id,
            kind: "voluntary_refund",
            targetType: operation.targetType,
            amount: operation.amount,
            currency: operation.currency,
            tokenAmount: operation.tokenAmount,
            tokensReserved: operation.tokensReserved,
            providerPaymentId: operation.providerPaymentId ?? undefined,
            providerResourceId: operation.providerResourceId ?? undefined,
            reason: operation.reason ?? undefined,
        }
    }

    private static toCancellationRecovery(
        operation: CancellationRecoveryRecord,
        refundStatusByTarget: Map<string, PaymentAdjustmentStatus>,
    ): PaymentOperationRecovery {
        return {
            owner: PaymentRecoveryManager.requireOwner(operation.owner),
            id: operation.id,
            kind: "membership_cancellation",
            targetType: "subscription",
            linkedRefundStatus: operation.linkedRefundTarget
                ? refundStatusByTarget.get(operation.linkedRefundTarget)
                : undefined,
            providerSubscriptionId: operation.providerSubscriptionId ?? undefined,
            providerResourceId: operation.providerResourceId ?? undefined,
            cancelAtPeriodEnd: operation.cancelAtPeriodEnd,
            reason: operation.reason ?? undefined,
        }
    }

    private static requireOwner<T extends { name: string }>(owner: T | null | undefined): T {
        if (!owner) {
            throw createError({ statusCode: 500, statusMessage: "A payment operation has no owner." })
        }
        return owner
    }
}
