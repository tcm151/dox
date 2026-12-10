import { createError } from "h3"
import { parseRecordId } from "../../../shared/utils/records"
import type { PaymentAdjustmentActionReview } from "@@/shared/types/payments"

interface MembershipCancellationContext extends PaymentAdjustmentActionReview {
    providerSubscriptionId: string
    refundTargetId?: string
}

export class CancellationManager {
    private readonly currency: string

    constructor(currency: string) {
        this.currency = currency
    }

    // TODO need to revist this for improvements
    async startCancellation(subscriptionId: string, actorId: string): Promise<MembershipCancellationContext> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($actor) OR !record::exists($subscription) {
                    fn::http(404, "Membership not found.");
                };
                IF $subscription.checkout.user != $actor OR $subscription.checkout.provider.subscriptionId = NONE {
                    fn::http(404, "Membership not found.");
                };

                LET $invoice = (
                    SELECT id, amount, currency, paidAt
                    FROM ONLY subscriptionInvoice
                    WHERE subscription = $subscription
                    AND status = "paid"
                    AND paidAt != NONE
                    ORDER BY paidAt DESC
                    LIMIT 1
                );
                LET $benefit = (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice.id
                    AND type = "token_stipend"
                    LIMIT 1
                );

                LET $creditedTokens = IF $benefit.status = "applied" THEN $benefit.details.tokens ELSE 0 END;
                LET $existingRefund = (
                    SELECT VALUE status
                    FROM ONLY paymentAdjustment
                    WHERE target = $invoice.id
                    AND kind = "voluntary_refund"
                    LIMIT 1
                );
                LET $providerAdjustment = (
                    SELECT VALUE id
                    FROM ONLY paymentAdjustment
                    WHERE target = $invoice.id
                    AND kind = "provider_adjustment"
                    LIMIT 1
                );

                LET $recentInvoice = IF $invoice = NONE THEN false
                    ELSE $invoice.paidAt >= time::now() - 48h
                END;

                LET $shouldRefund = $recentInvoice
                    AND $subscription.status IN ["active", "overdue"]
                    AND $subscription.checkout.user.tokens >= $creditedTokens
                    AND $providerAdjustment = NONE
                    AND ($existingRefund = NONE OR $existingRefund IN ["pending", "completed"]);

                LET $existing = (
                    SELECT id, kind, status, cancelAtPeriodEnd, createdAt, updatedAt, providerResourceId, reason
                    FROM ONLY paymentAdjustment
                    WHERE target = $subscription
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
                        owner: $subscription.checkout.user.{ id, name, tokens },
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
                LET $operation = (
                    CREATE ONLY paymentAdjustment SET
                        kind = "membership_cancellation",
                        target = $subscription,
                        events = [],
                        status = "pending",
                        cancelAtPeriodEnd = $cancelAtPeriodEnd
                );

                CREATE ONLY paymentHistory SET
                    actor = $actor,
                    target = $operation.id,
                    action = "membership.cancellation.requested",
                    details = {
                        cancelAtPeriodEnd: $cancelAtPeriodEnd,
                        invoice: IF $shouldRefund THEN $invoice.id ELSE NONE END,
                        reservedTokens: IF $shouldRefund THEN $creditedTokens ELSE 0 END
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
            .addParameter("currency", this.currency)
            .queryValue<MembershipCancellationContext>()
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
                        status = "failed",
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

                LET $operation = (
                    SELECT id
                    FROM ONLY paymentAdjustment
                    WHERE target = $invoice.subscription
                    AND kind = "membership_cancellation"
                    LIMIT 1
                );

                IF $operation != NONE AND $operation.status = "review" {
                    LET $requestedInvoice = (
                        SELECT VALUE details.invoice
                        FROM ONLY paymentHistory
                        WHERE target = $operation.id
                        AND action = "membership.cancellation.requested"
                        ORDER BY time DESC
                        LIMIT 1
                    );

                    IF $requestedInvoice = $invoice AND $operation.cancelAtPeriodEnd = false {
                        LET $refund = (
                            SELECT VALUE status
                            FROM ONLY paymentAdjustment
                            WHERE target = $invoice
                            AND kind = "voluntary_refund"
                            LIMIT 1
                        );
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

                LET $request = (
                    SELECT details
                    FROM ONLY paymentHistory
                    WHERE target = $operation
                    AND action = "membership.cancellation.requested"
                    ORDER BY time DESC
                    LIMIT 1
                );

                LET $refundTarget = $request.details.invoice;
                IF $refundTarget != NONE {
                    LET $refundStatus = (
                        SELECT VALUE status
                        FROM ONLY paymentAdjustment
                        WHERE target = $refundTarget
                        AND kind = "voluntary_refund"
                        LIMIT 1
                    );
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
}
