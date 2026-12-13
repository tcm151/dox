import { createError } from "h3"
import type { PaymentAdjustmentReview, PaymentRecovery } from "@@/shared/types/requests"

interface CancellationReview {
    createdAt: string
    recovery: Extract<PaymentRecovery, { kind: "membership_cancellation" }>
}

type MembershipCancellation = Extract<PaymentAdjustmentReview, { kind: "membership_cancellation" }> & {
    providerSubscriptionId: string
    refundTargetId?: string
}

export class CancellationManager {
    private readonly currency: string

    constructor(currency: string) {
        this.currency = currency
    }

    static async listRecoveryReviews(): Promise<CancellationReview[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT createdAt, {
                    owner: IF target.checkout.user = NONE
                        THEN fn::http(500, "A payment operation has no owner.")
                        ELSE target.checkout.user.{ name }
                    END,
                    id: id,
                    kind: "membership_cancellation",
                    targetType: "subscription",
                    linkedRefundStatus: IF $parent.refundInvoice = NONE THEN NONE
                        ELSE $parent.refundInvoice.adjustments[WHERE $this.kind = "voluntary_refund"].first().status
                    END,
                    providerSubscriptionId: target.checkout.provider.subscriptionId,
                    providerResourceId: providerResourceId,
                    cancelAtPeriodEnd: cancelAtPeriodEnd,
                    reason: reason
                } AS recovery
                FROM paymentAdjustment
                WHERE kind = "membership_cancellation"
                AND status = "review"
                ORDER BY createdAt DESC;
            `)
            .queryAll<CancellationReview>()
    }

    async startCancellation(subscriptionId: string, actorId: string, admin = false): Promise<MembershipCancellation> {
        return await this.createCancellation(subscriptionId, actorId, admin)
    }

    async startCancellationAfterRefund(subscriptionId: string, invoiceId: string, actorId: string, admin = false): Promise<MembershipCancellation> {
        return await this.createCancellation(subscriptionId, actorId, admin, invoiceId)
    }

    private async createCancellation(subscriptionId: string, actorId: string, admin: boolean, refundInvoiceId?: string): Promise<MembershipCancellation> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($actor) OR !record::exists($subscription) {
                    fn::http(404, "Membership not found.");
                };
                IF $admin AND !($actor.roles CONTAINS "admin") {
                    fn::http(403, "Administrator access is required.");
                };
                IF (!$admin AND $subscription.checkout.user != $actor) OR $subscription.checkout.provider.subscriptionId = NONE {
                    fn::http(404, "Membership not found.");
                };

                IF $refundInvoice != NONE AND (!record::exists($refundInvoice) OR $refundInvoice.subscription != $subscription) {
                    fn::http(404, "Membership invoice not found.");
                };
                LET $requestedRefund = IF $refundInvoice = NONE THEN NONE
                    ELSE $refundInvoice.adjustments[WHERE $this.kind = "voluntary_refund"].first()
                END;
                IF $refundInvoice != NONE AND $requestedRefund.status != "completed" {
                    fn::http(409, "An immediate cancellation requires a completed membership invoice refund.");
                };

                LET $invoice = IF $refundInvoice != NONE THEN $refundInvoice ELSE (
                    SELECT id, status, amount, currency, paidAt, benefits, adjustments
                    FROM ONLY $subscription.invoices
                    ORDER BY periodStart DESC, createdAt DESC, id DESC
                    LIMIT 1
                ) END;
                LET $existingRefund = IF $invoice = NONE THEN NONE
                    ELSE $invoice.adjustments[WHERE $this.kind = "voluntary_refund"].first()
                END;
                LET $hasUnresolvedRefund = array::len((
                    SELECT VALUE id
                    FROM paymentAdjustment
                    WHERE kind = "voluntary_refund"
                    AND record::tb(target) = "subscriptionInvoice"
                    AND target.subscription = $subscription
                    AND (
                        status = "pending"
                        OR (status = "review" AND (
                            reason = NONE
                            OR reason != "insufficient_balance"
                            OR providerResourceId != NONE
                        ))
                    )
                    LIMIT 1
                )) > 0;
                IF $refundInvoice = NONE AND $hasUnresolvedRefund {
                    fn::http(409, "A membership invoice refund is unresolved. Wait for its outcome before requesting cancellation.");
                };

                LET $cancelImmediately = $existingRefund != NONE AND $existingRefund.status = "completed";
                LET $existing = $subscription.adjustments[WHERE $this.kind = "membership_cancellation"].first();

                IF $existing != NONE {
                    IF $cancelImmediately AND $existing.cancelAtPeriodEnd != false {
                        UPDATE $existing SET
                            status = "pending",
                            reason = NONE,
                            resolution = NONE,
                            resolvedBy = NONE,
                            resolvedAt = NONE,
                            providerResourceId = NONE,
                            refundInvoice = $invoice.id,
                            cancelAtPeriodEnd = false,
                            updatedAt = time::now();

                        CREATE ONLY paymentHistory SET
                            actor = $actor,
                            target = $existing.id,
                            action = "membership.cancellation.refund_confirmed",
                            details = {
                                invoice: $invoice.id,
                                from: $existing.cancelAtPeriodEnd,
                                to: false
                            };

                        RETURN {
                            id: $existing.id,
                            kind: "membership_cancellation",
                            target: $subscription,
                            targetType: "subscription",
                            status: "pending",
                            owner: $subscription.checkout.user.{ id, name, tokens },
                            amount: $invoice.amount ?? 0,
                            currency: $invoice.currency ?? $currency,
                            reservedTokens: 0,
                            cancelAtPeriodEnd: false,
                            providerSubscriptionId: $subscription.checkout.provider.subscriptionId,
                            refundTargetId: $invoice.id,
                            createdAt: $existing.createdAt,
                            updatedAt: time::now()
                        };
                    };

                    RETURN {
                        id: $existing.id,
                        kind: $existing.kind,
                        target: $subscription,
                        targetType: "subscription",
                        status: $existing.status,
                        reason: $existing.reason,
                        owner: $subscription.checkout.user.{ id, name, tokens },
                        amount: $invoice.amount ?? 0,
                        currency: $invoice.currency ?? $currency,
                        reservedTokens: 0,
                        providerResourceId: $existing.providerResourceId,
                        cancelAtPeriodEnd: $existing.cancelAtPeriodEnd,
                        providerSubscriptionId: $subscription.checkout.provider.subscriptionId,
                        refundTargetId: IF $existing.cancelAtPeriodEnd = false
                            THEN $existing.refundInvoice ELSE NONE END,
                        createdAt: $existing.createdAt,
                        updatedAt: $existing.updatedAt
                    };
                };

                IF $subscription.status NOT IN ["active", "overdue"] {
                    fn::http(409, "Only an active membership can be canceled.");
                };

                LET $cancelAtPeriodEnd = !$cancelImmediately;
                LET $operation = (
                    CREATE ONLY paymentAdjustment SET
                        kind = "membership_cancellation",
                        target = $subscription,
                        events = [],
                        status = "pending",
                        refundInvoice = IF $cancelImmediately THEN $invoice.id ELSE NONE END,
                        cancelAtPeriodEnd = $cancelAtPeriodEnd
                );

                CREATE ONLY paymentHistory SET
                    actor = $actor,
                    target = $operation.id,
                    action = "membership.cancellation.requested",
                    details = {
                        cancelAtPeriodEnd: $cancelAtPeriodEnd,
                        invoice: IF $cancelImmediately THEN $invoice.id ELSE NONE END,
                        reservedTokens: 0
                    };

                RETURN {
                    id: $operation.id,
                    kind: "membership_cancellation",
                    target: $subscription,
                    targetType: "subscription",
                    status: "pending",
                    owner: $subscription.checkout.user.{ id, name, tokens },
                    amount: $invoice.amount ?? 0,
                    currency: $invoice.currency ?? $currency,
                    reservedTokens: 0,
                    cancelAtPeriodEnd: $cancelAtPeriodEnd,
                    providerSubscriptionId: $subscription.checkout.provider.subscriptionId,
                    refundTargetId: $operation.refundInvoice,
                    createdAt: time::now()
                };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("subscription", subscriptionId)
            .addRecord("refundInvoice", refundInvoiceId)
            .addParameter("admin", admin)
            .addParameter("currency", this.currency)
            .queryValue<MembershipCancellation>()
    }

    async confirmCancellation(operationId: string, providerId: string, cancelAtPeriodEnd: boolean): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation) OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.target.checkout.provider.subscriptionId != $providerSubscriptionId OR $operation.cancelAtPeriodEnd != $cancelAtPeriodEnd {
                    fn::http(409, "The provider cancellation does not match the stored operation.");
                };
                IF $operation.status = "completed" {
                    RETURN { status: "completed" };
                };
                IF $operation.status NOT IN ["pending", "review"] {
                    fn::http(409, "The membership cancellation is no longer active.");
                };

                UPDATE $operation SET
                    status = "completed",
                    providerResourceId = $providerSubscriptionId,
                    resolvedAt = time::now(),
                    updatedAt = time::now();

                CREATE ONLY paymentHistory SET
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
            .addParameter("providerSubscriptionId", providerId)
            .addParameter("cancelAtPeriodEnd", cancelAtPeriodEnd)
            .queryValue<{ status: string }>()
    }

    async markCancellationFailed(operationId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation) OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };

                IF $operation.status = "pending" {
                    UPDATE $operation SET
                        status = "review",
                        updatedAt = time::now();

                    CREATE ONLY paymentHistory SET
                        actor = NONE,
                        target = $operation,
                        action = "membership.cancellation.failed",
                        details = { cancelAtPeriodEnd: $operation.cancelAtPeriodEnd };
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .execute()
    }

    async setCancellationTiming(operationId: string, cancelAtPeriodEnd: boolean): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation) OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.status != "pending" {
                    fn::http(409, "The membership cancellation is no longer active.");
                };

                UPDATE $operation SET
                    cancelAtPeriodEnd = $cancelAtPeriodEnd,
                    updatedAt = time::now();
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("cancelAtPeriodEnd", cancelAtPeriodEnd)
            .execute()
    }

    async markCancellationUncertain(operationId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation) OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.status = "pending" {
                    UPDATE $operation SET
                        status = "review",
                        updatedAt = time::now();
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .execute()
    }

    async schedulePeriodEndAfterRefundFailure(invoiceId: string, actorId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($admin) OR !($admin.roles CONTAINS "admin") {
                    fn::http(403, "Administrator access is required.");
                };
                IF !record::exists($invoice) {
                    fn::http(404, "Membership invoice not found.");
                };

                LET $operation = $invoice.cancellations[WHERE $this.kind = "membership_cancellation"].first();

                IF $operation != NONE AND $operation.status = "review" AND $operation.cancelAtPeriodEnd = false {
                    LET $refund = $invoice.adjustments[WHERE $this.kind = "voluntary_refund"].first().status;
                    IF $refund IN ["failed", "canceled"] {
                        UPDATE $operation.id SET
                            cancelAtPeriodEnd = true,
                            updatedAt = time::now();

                        CREATE ONLY paymentHistory SET
                            actor = $admin,
                            target = $operation.id,
                            action = "membership.cancellation.timing_adjusted",
                            details = {
                                from: false,
                                to: true,
                                reason: "invoice_refund_not_succeeded",
                                invoice: $invoice
                            };
                    };
                };
            `)
            .addTransaction()
            .addRecord("admin", actorId)
            .addRecord("invoice", invoiceId)
            .execute()
    }

    async resolveAdminCancellation(operationId: string, actorId: string, outcome: "provider_succeeded" | "no_action"): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($admin) OR !($admin.roles CONTAINS "admin") {
                    fn::http(403, "Administrator access is required.");
                };
                IF !record::exists($operation) OR $operation.kind != "membership_cancellation" {
                    fn::http(404, "Membership cancellation operation not found.");
                };
                IF $operation.status != "review" {
                    fn::http(409, "The membership cancellation is no longer awaiting review.");
                };

                IF $outcome = "no_action" {
                    UPDATE $operation SET
                        resolution = "admin_no_action",
                        resolvedBy = $admin,
                        resolvedAt = NONE,
                        updatedAt = time::now();

                    CREATE ONLY paymentHistory SET
                        actor = $admin,
                        target = $operation,
                        action = "membership.cancellation.admin_no_action",
                        details = { resolution: "admin_no_action" };

                    RETURN { status: "review" };
                };

                IF $operation.refundInvoice != NONE {
                    LET $refundStatus = $operation.refundInvoice.adjustments[WHERE $this.kind = "voluntary_refund"].first().status;
                    IF $refundStatus != NONE AND $refundStatus NOT IN ["completed", "failed", "canceled"] {
                        fn::http(409, "Resolve the associated invoice refund before resolving this cancellation.");
                    };
                    IF !$operation.cancelAtPeriodEnd AND $refundStatus != "completed" {
                        fn::http(409, "An immediate cancellation requires a completed invoice refund.");
                    };
                }
                ELSE IF !$operation.cancelAtPeriodEnd {
                    fn::http(409, "An immediate cancellation requires a completed invoice refund.");
                };

                LET $subscription = $operation.target;
                IF !record::exists($subscription) OR !record::exists($subscription.checkout) {
                    fn::http(404, "Membership not found.");
                };
                IF $subscription.checkout.provider.subscriptionId = NONE OR $operation.cancelAtPeriodEnd = NONE {
                    fn::http(409, "The cancellation is missing its verified provider context.");
                };
                IF $subscription.status NOT IN ["active", "overdue", "canceled"] {
                    fn::http(409, "The membership is not in a state that can be reconciled.");
                };
                IF $subscription.status = "canceled" AND $subscription.cancelAtExpiry != $operation.cancelAtPeriodEnd {
                    fn::http(409, "The stored membership cancellation conflicts with the confirmed provider outcome.");
                };

                IF $subscription.status != "canceled" AND $operation.cancelAtPeriodEnd {
                    LET $previousCancelAtExpiry = $subscription.cancelAtExpiry;

                    UPDATE $subscription SET
                        cancelAtExpiry = true,
                        updatedAt = time::now();

                    IF !$previousCancelAtExpiry {
                        CREATE ONLY paymentHistory SET
                            actor = $admin,
                            target = $subscription,
                            action = "membership.cancellation.scheduled",
                            details = { from: false, to: true, resolution: "admin_provider_succeeded" };
                    };
                }
                ELSE IF $subscription.status != "canceled" {
                    LET $previousStatus = $subscription.status;
                    
                    UPDATE $subscription SET
                        status = "canceled",
                        cancelAtExpiry = false,
                        canceledAt = time::now(),
                        updatedAt = time::now();

                    UPDATE $subscription.checkout SET
                        reservation = NONE;

                    CREATE ONLY paymentHistory SET
                        actor = $admin,
                        target = $subscription,
                        action = "membership.status.changed",
                        details = {
                            from: $previousStatus,
                            to: "canceled",
                            resolution: "admin_provider_succeeded"
                        };
                };

                UPDATE $operation SET
                    status = "completed",
                    providerResourceId = $subscription.checkout.provider.subscriptionId,
                    resolution = "admin_provider_succeeded",
                    resolvedBy = $admin,
                    resolvedAt = time::now(),
                    updatedAt = time::now();

                CREATE ONLY paymentHistory SET
                    actor = $admin,
                    target = $operation,
                    action = "membership.cancellation.completed",
                    details = {
                        cancelAtPeriodEnd: $operation.cancelAtPeriodEnd,
                        providerSubscriptionId: $subscription.checkout.provider.subscriptionId,
                        resolution: "admin_provider_succeeded"
                    };

                RETURN { status: "completed" };
            `)
            .addTransaction()
            .addRecord("admin", actorId)
            .addRecord("operation", operationId)
            .addParameter("outcome", outcome)
            .queryValue<{ status: string }>()
    }

    async completeProviderCancellation(operationId: string, subscriptionId: string, providerSubscriptionId: string, cancelAtPeriodEnd: boolean): Promise<void> {
        if (cancelAtPeriodEnd) {
            await this.applyProviderCancellationTiming(subscriptionId, true)
        }
        else {
            await this.applyProviderCancellation(subscriptionId, false, new Date())
        }
        await this.confirmCancellation(operationId, providerSubscriptionId, cancelAtPeriodEnd)
    }

    async applyProviderCancellation(subscriptionId: string, cancelAtExpiry: boolean, canceledAt: Date): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF record::exists($subscription) AND $subscription.status != "canceled" {
                    LET $previousStatus = $subscription.status;
                    UPDATE $subscription SET
                        status = "canceled",
                        cancelAtExpiry = $cancelAtExpiry,
                        canceledAt = $canceledAt,
                        updatedAt = time::now();

                    UPDATE $subscription.checkout SET
                        reservation = NONE;

                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $subscription,
                        action = "membership.status.changed",
                        details = {
                            from: $previousStatus,
                            to: "canceled"
                        };
                };
            `)
            .addTransaction()
            .addRecord("subscription", subscriptionId)
            .addParameter("cancelAtExpiry", cancelAtExpiry)
            .addParameter("canceledAt", canceledAt)
            .execute()
    }

    async applyProviderCancellationTiming(subscriptionId: string, cancelAtExpiry: boolean): Promise<void> {
        const action = cancelAtExpiry ? "membership.cancellation.scheduled" : "membership.cancellation.unscheduled"
        await new DatabaseQuery()
            .addSql(`
                IF record::exists($subscription)
                AND $subscription.status != "canceled"
                AND $subscription.cancelAtExpiry != $cancelAtExpiry {
                    UPDATE $subscription SET
                        cancelAtExpiry = $cancelAtExpiry,
                        updatedAt = time::now();

                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $subscription,
                        action = $action,
                        details = {
                            from: !$cancelAtExpiry,
                            to: $cancelAtExpiry
                        };
                };
            `)
            .addTransaction()
            .addRecord("subscription", subscriptionId)
            .addParameter("cancelAtExpiry", cancelAtExpiry)
            .addParameter("action", action)
            .execute()
    }

}
