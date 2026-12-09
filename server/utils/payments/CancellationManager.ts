import { createError } from "h3"
import { parseRecordId } from "../../../shared/utils/records"
import type {
    PaymentAdjustmentActionReview,
    PaymentProviderConfig,
} from "@@/shared/types/payments"

interface MembershipCancellationContext extends PaymentAdjustmentActionReview {
    providerSubscriptionId: string
    refundTargetId?: string
}

export class CancellationManager {
    private readonly provider: string
    private readonly currency: string

    constructor(config: PaymentProviderConfig) {
        this.provider = config.payments.provider
        this.currency = config.payments.currency
    }

    async beginMembershipCancellation(subscriptionId: string, actorId: string): Promise<MembershipCancellationContext> {
        const parsed = parseRecordId(subscriptionId)
        if (!parsed || parsed.table !== "subscription") {
            throw createError({ statusCode: 400, statusMessage: "The membership ID is invalid." })
        }
        const operationId = `paymentAdjustment:membership_cancellation_${parsed.id}`
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($actor) OR !record::exists($subscription)
                    OR !record::exists($subscription.checkout)
                    OR !record::exists($subscription.checkout.user) {
                    fn::http(404, "Membership not found.");
                };
                IF $subscription.checkout.user != $actor
                    OR $subscription.checkout.provider.id != $provider
                    OR $subscription.checkout.provider.subscriptionId = NONE {
                    fn::http(404, "Membership not found.");
                };
                LET $invoice = (
                    SELECT id, amount, currency, paidAt
                    FROM subscriptionInvoice
                    WHERE subscription = $subscription
                    AND status = "paid"
                    AND paidAt != NONE
                    ORDER BY paidAt DESC
                    LIMIT 1
                );
                LET $benefit = IF $invoice = NONE THEN NONE ELSE (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice.id
                    AND type = "token_stipend"
                    LIMIT 1
                ) END;
                LET $creditedTokens = IF $benefit.status = "applied" THEN $benefit.details.tokens ELSE 0 END;
                LET $existingRefund = IF $invoice = NONE THEN NONE ELSE (
                    SELECT id, status
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $invoice.id
                    AND kind = "voluntary_refund"
                    LIMIT 1
                ) END;
                LET $providerAdjustment = IF $invoice = NONE THEN NONE ELSE (
                    SELECT id
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $invoice.id
                    AND kind = "provider_adjustment"
                    LIMIT 1
                ) END;
                LET $recentInvoice = IF $invoice = NONE THEN false
                    ELSE $invoice.paidAt >= time::now() - 48h
                END;
                LET $shouldRefund = $recentInvoice
                    AND $subscription.status IN ["active", "overdue"]
                    AND $subscription.checkout.user.tokens >= $creditedTokens
                    AND $providerAdjustment = NONE
                    AND ($existingRefund = NONE OR $existingRefund.status IN ["pending", "provider_succeeded", "completed"]);
                LET $existing = (
                    SELECT id, kind, status, cancelAtPeriodEnd, createdAt, updatedAt, providerResourceId, reason
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $subscription
                    AND kind = "membership_cancellation"
                    LIMIT 1
                );
                IF $existing != NONE {
                    RETURN {
                        id: $existing.id,
                        kind: $existing.kind,
                        target: $subscription,
                        targetType: "subscription",
                        status: $existing.status,
                        reason: $existing.reason,
                        owner: {
                            id: $subscription.checkout.user,
                            name: $subscription.checkout.user.name,
                            tokens: $subscription.checkout.user.tokens
                        },
                        amount: $invoice.amount ?? 0,
                        currency: $invoice.currency ?? $currency,
                        reservedTokens: IF $existing.cancelAtPeriodEnd = false AND $existing.status != "failed"
                            THEN $creditedTokens ELSE 0 END,
                        providerResourceId: $existing.providerResourceId,
                        cancelAtPeriodEnd: $existing.cancelAtPeriodEnd,
                        providerSubscriptionId: $subscription.checkout.provider.subscriptionId,
                        refundTargetId: IF $existing.cancelAtPeriodEnd = false AND $invoice != NONE
                            THEN $invoice.id ELSE NONE END,
                        createdAt: $existing.createdAt,
                        updatedAt: $existing.updatedAt
                    };
                };
                IF $subscription.status NOT IN ["active", "overdue"] {
                    fn::http(409, "Only an active membership can be canceled.");
                };
                LET $cancelAtPeriodEnd = !$shouldRefund;
                CREATE ONLY $operationId SET
                    provider = $provider,
                    kind = "membership_cancellation",
                    target = $subscription,
                    events = [],
                    status = "pending",
                    cancelAtPeriodEnd = $cancelAtPeriodEnd;
                CREATE ONLY purchaseHistory SET
                    actor = $actor,
                    target = $operationId,
                    action = "membership.cancellation.requested",
                    details = {
                        cancelAtPeriodEnd: $cancelAtPeriodEnd,
                        invoice: IF $shouldRefund THEN $invoice.id ELSE NONE END,
                        reservedTokens: IF $shouldRefund THEN $creditedTokens ELSE 0 END
                    };
                RETURN {
                    id: $operationId,
                    kind: "membership_cancellation",
                    target: $subscription,
                    targetType: "subscription",
                    status: "pending",
                    owner: {
                        id: $subscription.checkout.user,
                        name: $subscription.checkout.user.name,
                        tokens: $subscription.checkout.user.tokens
                    },
                    amount: $invoice.amount ?? 0,
                    currency: $invoice.currency ?? $currency,
                    reservedTokens: IF $shouldRefund THEN $creditedTokens ELSE 0 END,
                    cancelAtPeriodEnd: $cancelAtPeriodEnd,
                    providerSubscriptionId: $subscription.checkout.provider.subscriptionId,
                    refundTargetId: IF $shouldRefund THEN $invoice.id ELSE NONE END,
                    createdAt: time::now()
                };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("subscription", subscriptionId)
            .addRecord("operationId", operationId)
            .addParameter("provider", this.provider)
            .addParameter("currency", this.currency)
            .queryValue<MembershipCancellationContext>()
    }

    async recordCancellationResult(operationId: string, providerId: string, cancelAtPeriodEnd: boolean): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.target.checkout.provider.subscriptionId != $providerSubscriptionId
                    OR $operation.cancelAtPeriodEnd != $cancelAtPeriodEnd {
                    fn::http(409, "The provider cancellation does not match the stored operation.");
                };
                IF $operation.status = "completed" {
                    RETURN { status: "completed" };
                };
                IF $operation.status NOT IN ["pending", "provider_succeeded", "review"] {
                    fn::http(409, "The membership cancellation is no longer active.");
                };
                UPDATE $operation SET
                    status = "completed",
                    providerResourceId = $providerSubscriptionId,
                    resolvedAt = time::now(),
                    updatedAt = time::now();
                CREATE ONLY purchaseHistory SET
                    actor = NONE,
                    target = $operation,
                    action = "membership.cancellation.completed",
                    details = {
                        cancelAtPeriodEnd: $cancelAtPeriodEnd,
                        providerSubscriptionId: $providerSubscriptionId
                    };
                RETURN { status: "completed" };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("provider", this.provider)
            .addParameter("providerSubscriptionId", providerId)
            .addParameter("cancelAtPeriodEnd", cancelAtPeriodEnd)
            .queryValue<{ status: string }>()
    }

    async markCancellationFailed(operationId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.status IN ["pending", "provider_succeeded"] {
                    UPDATE $operation SET
                        status = "failed",
                        updatedAt = time::now();
                    CREATE ONLY purchaseHistory SET
                        actor = NONE,
                        target = $operation,
                        action = "membership.cancellation.failed",
                        details = { cancelAtPeriodEnd: $operation.cancelAtPeriodEnd };
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("provider", this.provider)
            .execute()
    }

    async setCancellationTiming(operationId: string, cancelAtPeriodEnd: boolean): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.status NOT IN ["pending", "provider_succeeded"] {
                    fn::http(409, "The membership cancellation is no longer active.");
                };
                UPDATE $operation SET
                    cancelAtPeriodEnd = $cancelAtPeriodEnd,
                    updatedAt = time::now();
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("provider", this.provider)
            .addParameter("cancelAtPeriodEnd", cancelAtPeriodEnd)
            .execute()
    }

    async markCancellationUncertain(operationId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.status IN ["pending", "provider_succeeded"] {
                    UPDATE $operation SET
                        status = "review",
                        updatedAt = time::now();
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("provider", this.provider)
            .execute()
    }
}
