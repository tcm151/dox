import { createError } from "h3"
import { parseRecordId } from "../../../shared/utils/records"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import type { PaymentAdjustmentActionReview, PaymentAdjustmentResolution, PaymentAdjustmentStatus, PaymentRefundResult } from "@@/shared/types/payments"

export interface RefundContext extends PaymentAdjustmentActionReview {
    providerSessionId?: string
    providerInvoiceId?: string
    providerSubscriptionId?: string
}

export class RefundManager {
    private readonly currency: string

    constructor(currency: string) {
        this.currency = currency
    }

    async reserveRefund(targetId: string, actorId: string, admin = false): Promise<RefundContext> {
        const target = parseRecordId(targetId)
        if (!target || (target.table !== "checkout" && target.table !== "subscriptionInvoice")) {
            throw createError({ statusCode: 400, statusMessage: "The refund target is invalid." })
        }

        return target.table === "checkout"
            ? await this.reserveCheckoutRefund(targetId, actorId, admin)
            : await this.reserveInvoiceRefund(targetId, actorId, admin)
    }

    async recordRefundResult(
        operationId: string,
        result: PaymentRefundResult,
        eventId?: string,
        adminResolution?: {
            actorId: string
            resolution: Extract<PaymentAdjustmentResolution, "admin_provider_succeeded" | "admin_provider_not_succeeded">
        },
    ): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.kind != "voluntary_refund" {
                    fn::http(404, "Refund operation not found.");
                };
                LET $targetType = record::tb($operation.target);
                IF $targetType NOT IN ["checkout", "subscriptionInvoice"] {
                    fn::http(500, "Refund operation has an invalid target record.");
                };
                LET $paymentEvent = IF !$hasEventId THEN NONE ELSE (
                    SELECT VALUE id
                    FROM ONLY paymentEvent
                    WHERE event.id = $eventId
                    LIMIT 1
                ) END;
                IF $hasEventId AND $paymentEvent = NONE {
                    fn::http(404, "Payment event not found.");
                };
                IF $hasAdminResolution AND (!record::exists($admin) OR !($admin.roles CONTAINS "admin")) {
                    fn::http(403, "Administrator access is required.");
                };
                IF $hasAdminResolution AND $operation.status != "review" {
                    fn::http(409, "The refund operation is no longer awaiting review.");
                };
                LET $events = IF $paymentEvent = NONE THEN $operation.events
                    ELSE array::union($operation.events, [$paymentEvent])
                END;

                LET $resourceConflict = $providerResourceId != NONE AND $operation.providerResourceId != NONE AND $operation.providerResourceId != $providerResourceId;
                LET $statusConflict =
                    ($operation.status = "completed" AND $resultStatus != "succeeded")
                    OR ($operation.status IN ["failed", "canceled"] AND $resultStatus != $operation.status);
                LET $previousStatus = $operation.status;
                LET $previousReason = $operation.reason;
                LET $previousResourceId = $operation.providerResourceId;
                LET $newConflictEvent = $paymentEvent != NONE AND !($operation.events CONTAINS $paymentEvent);

                IF $resourceConflict OR $statusConflict {
                    UPDATE $operation SET
                        status = "review",
                        reason = "provider_conflict",
                        events = $events,
                        providerResourceId = $operation.providerResourceId ?? $providerResourceId,
                        resolvedAt = NONE,
                        updatedAt = time::now();

                    IF $previousStatus != "review" OR $previousReason != "provider_conflict" OR $newConflictEvent {
                        CREATE ONLY paymentHistory SET
                            actor = NONE,
                            target = $operation,
                            action = "payment.refund.provider_conflict",
                            details = {
                                expectedStatus: $previousStatus,
                                receivedStatus: $resultStatus,
                                expectedResourceId: $previousResourceId,
                                receivedResourceId: $providerResourceId,
                                failureReason: IF $hasFailureReason THEN $failureReason ELSE NONE END,
                                eventId: IF $hasEventId THEN $eventId ELSE NONE END
                            };
                    };
                    RETURN { status: "review" };
                };

                IF $operation.status IN ["completed", "failed", "canceled"] {
                    UPDATE $operation SET
                        events = $events,
                        providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                        updatedAt = time::now();

                    RETURN { status: $operation.status };
                };
                IF $operation.status = "review" AND $operation.reason != NONE AND !$hasAdminResolution {
                    UPDATE $operation SET
                        events = $events,
                        providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                        updatedAt = time::now();

                    RETURN { status: "review" };
                };

                IF $operation.status NOT IN ["pending", "review"] {
                    fn::http(409, "The refund operation is no longer active.");
                };

                LET $owner = IF $targetType = "checkout"
                    THEN $operation.target.user
                    ELSE $operation.target.subscription.checkout.user
                END;

                LET $reservedTokens = IF $targetType = "checkout"
                    THEN math::sum(
                        $operation.target.items
                            .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                            .map(|$item| $item.fulfillment.tokens * $item.quantity)
                    )
                    ELSE (
                        SELECT VALUE details.tokens
                        FROM ONLY subscriptionBenefit
                        WHERE invoice = $operation.target
                        AND type = "token_stipend"
                        AND status = "applied"
                        LIMIT 1
                    ) ?? 0
                END;

                IF $hasAdminResolution AND $resultStatus = "succeeded"
                    AND $reservedTokens > 0 AND $operation.debitAppliedAt = NONE {
                    fn::http(409, "The reserved tokens were already restored; this refund cannot be finalized without changing the wallet.");
                };

                IF $resultStatus IN ["failed", "canceled"] {
                    LET $failureAction = IF $resultStatus = "canceled"
                        THEN "payment.refund.canceled"
                        ELSE "payment.refund.failed"
                    END;
                    IF $operation.debitAppliedAt != NONE AND $owner.tokens + $reservedTokens <= $tokenBalanceLimit {
                        UPDATE $owner SET tokens += $reservedTokens;
                        UPDATE $operation SET
                            status = $resultStatus,
                            reason = NONE,
                            events = $events,
                            providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                            resolution = IF $hasAdminResolution THEN $adminResolution ELSE NONE END,
                            resolvedBy = IF $hasAdminResolution THEN $admin ELSE NONE END,
                            resolvedAt = IF $hasAdminResolution THEN time::now() ELSE NONE END,
                            debitAppliedAt = NONE,
                            updatedAt = time::now();
                        CREATE ONLY paymentHistory SET
                            actor = IF $hasAdminResolution THEN $admin ELSE NONE END,
                            target = $operation,
                            action = $failureAction,
                            details = {
                                providerStatus: $resultStatus,
                                restoredTokens: $reservedTokens,
                                providerResourceId: $providerResourceId,
                                failureReason: IF $hasFailureReason THEN $failureReason ELSE NONE END,
                                resolution: IF $hasAdminResolution THEN $adminResolution ELSE NONE END
                            };
                    }
                    ELSE IF $operation.debitAppliedAt != NONE {
                        UPDATE $operation SET
                            status = "review",
                            reason = "insufficient_balance",
                            events = $events,
                            providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                            resolution = IF $hasAdminResolution THEN $adminResolution ELSE NONE END,
                            resolvedBy = IF $hasAdminResolution THEN $admin ELSE NONE END,
                            resolvedAt = NONE,
                            updatedAt = time::now();

                        CREATE ONLY paymentHistory SET
                            actor = IF $hasAdminResolution THEN $admin ELSE NONE END,
                            target = $operation,
                            action = $failureAction,
                            details = {
                                providerStatus: $resultStatus,
                                restoredTokens: 0,
                                providerResourceId: $providerResourceId,
                                failureReason: IF $hasFailureReason THEN $failureReason ELSE NONE END,
                                resolution: IF $hasAdminResolution THEN $adminResolution ELSE NONE END
                            };
                    }
                    ELSE {
                        UPDATE $operation SET
                            status = $resultStatus,
                            reason = NONE,
                            events = $events,
                            providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                            resolution = IF $hasAdminResolution THEN $adminResolution ELSE NONE END,
                            resolvedBy = IF $hasAdminResolution THEN $admin ELSE NONE END,
                            resolvedAt = IF $hasAdminResolution THEN time::now() ELSE NONE END,
                            updatedAt = time::now();

                        CREATE ONLY paymentHistory SET
                            actor = IF $hasAdminResolution THEN $admin ELSE NONE END,
                            target = $operation,
                            action = $failureAction,
                            details = {
                                providerStatus: $resultStatus,
                                restoredTokens: 0,
                                providerResourceId: $providerResourceId,
                                failureReason: IF $hasFailureReason THEN $failureReason ELSE NONE END,
                                resolution: IF $hasAdminResolution THEN $adminResolution ELSE NONE END
                            };
                    };

                    RETURN { status: $operation.status };
                };

                IF $resultStatus = "succeeded" {
                    IF $targetType = "checkout" {
                        LET $pendingTokens = math::sum(
                            $operation.target.items
                                .filter(|$item| $item.type = "tokens" AND $item.status = "pending")
                                .map(|$item| $item.fulfillment.tokens * $item.quantity)
                        );
                        UPDATE $operation.target SET
                            items = array::map(items, |$item| {
                                IF $item.type = "tokens" AND $item.status = "pending" {
                                    object::extend($item, { status: "canceled" })
                                } ELSE {
                                    $item
                                }
                            });
                        IF $pendingTokens > 0 {
                            CREATE ONLY paymentHistory SET
                                actor = NONE,
                                target = $operation.target,
                                action = "tokens.canceled",
                                details = { tokens: $pendingTokens, reason: "voluntary_refund" };
                        };
                    };

                    UPDATE $operation SET
                        status = "completed",
                        reason = NONE,
                        events = $events,
                        providerResourceId = $providerResourceId,
                        resolution = IF $hasAdminResolution THEN $adminResolution ELSE NONE END,
                        resolvedBy = IF $hasAdminResolution THEN $admin ELSE NONE END,
                        resolvedAt = time::now(),
                        updatedAt = time::now();
                    CREATE ONLY paymentHistory SET
                        actor = IF $hasAdminResolution THEN $admin ELSE NONE END,
                        target = $operation,
                        action = "payment.refund.completed",
                        details = {
                            reservedTokens: $reservedTokens,
                            providerResourceId: $providerResourceId,
                            resolution: IF $hasAdminResolution THEN $adminResolution ELSE NONE END
                        };
                    RETURN { status: "completed" };
                };

                UPDATE $operation SET
                    status = "pending",
                    events = $events,
                    providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                    resolution = NONE,
                    resolvedBy = NONE,
                    resolvedAt = NONE,
                    updatedAt = time::now();
                RETURN { status: "pending" };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("providerResourceId", result.providerResourceId ?? null)
            .addParameter("resultStatus", result.status)
            .addParameter("failureReason", result.failureReason ?? null)
            .addParameter("hasFailureReason", result.failureReason !== undefined)
            .addParameter("eventId", eventId ?? "")
            .addParameter("hasEventId", eventId !== undefined)
            .addRecord("admin", adminResolution?.actorId)
            .addParameter("adminResolution", adminResolution?.resolution ?? null)
            .addParameter("hasAdminResolution", adminResolution !== undefined)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryValue<{ status: PaymentAdjustmentStatus }>()
    }

    async resolveReview(
        operationId: string,
        actorId: string,
        outcome: "provider_succeeded" | "provider_failed" | "provider_canceled" | "no_action",
        providerResourceId?: string,
    ): Promise<RefundContext> {
        const operation = await this.getRefundOperation(operationId)
        if (operation.status !== "review") {
            throw createError({ statusCode: 409, statusMessage: "The refund operation is no longer awaiting review." })
        }

        if (outcome === "no_action") {
            await new DatabaseQuery()
                .addSql(`
                    IF !record::exists($admin) OR !($admin.roles CONTAINS "admin") {
                        fn::http(403, "Administrator access is required.");
                    };
                    IF !record::exists($operation) OR $operation.kind != "voluntary_refund" {
                        fn::http(404, "Refund operation not found.");
                    };
                    IF $operation.status != "review" {
                        fn::http(409, "The refund operation is no longer awaiting review.");
                    };
                    UPDATE $operation SET
                        resolution = "admin_no_action",
                        resolvedBy = $admin,
                        resolvedAt = NONE,
                        updatedAt = time::now();
                    CREATE ONLY paymentHistory SET
                        actor = $admin,
                        target = $operation,
                        action = "payment.refund.admin_no_action",
                        details = {
                            resolution: "admin_no_action",
                            providerResourceId: $operation.providerResourceId
                        };
                `)
                .addTransaction()
                .addRecord("admin", actorId)
                .addRecord("operation", operationId)
                .execute()
            return await this.getRefundOperation(operationId)
        }

        if (outcome === "provider_succeeded" && !providerResourceId && !operation.providerResourceId) {
            throw createError({
                statusCode: 400,
                statusMessage: "A verified provider Refund ID is required to confirm success.",
            })
        }

        await this.recordRefundResult(
            operationId,
            {
                providerResourceId: providerResourceId ?? operation.providerResourceId,
                status: outcome === "provider_succeeded"
                    ? "succeeded"
                    : outcome === "provider_canceled"
                        ? "canceled"
                        : "failed",
            },
            undefined,
            {
                actorId,
                resolution: outcome === "provider_succeeded"
                    ? "admin_provider_succeeded"
                    : "admin_provider_not_succeeded",
            },
        )
        return await this.getRefundOperation(operationId)
    }

    async getUnresolvedRefundForTarget(targetId: string): Promise<RefundContext | undefined> {
        const operation = await new DatabaseQuery()
            .addSql(`
                SELECT id
                FROM ONLY paymentAdjustment
                WHERE target = $target
                AND kind = "voluntary_refund"
                AND (status = "pending" OR (status = "review" AND reason = NONE))
                LIMIT 1;
            `)
            .addRecord("target", targetId)
            .queryValue<{ id: string } | null>()

        return operation ? await this.getRefundOperation(operation.id) : undefined
    }

    async markRefundUncertain(operationId: string, eventId?: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.kind != "voluntary_refund" {
                    fn::http(404, "Refund operation not found.");
                };
                LET $paymentEvent = IF $hasEventId THEN (
                    SELECT VALUE id
                    FROM ONLY paymentEvent
                    WHERE event.id = $eventId
                    LIMIT 1
                ) ELSE NONE END;
                IF $hasEventId AND $paymentEvent = NONE {
                    fn::http(404, "Payment event not found.");
                };
                LET $events = IF $paymentEvent = NONE THEN $operation.events
                    ELSE array::union($operation.events, [$paymentEvent])
                END;
                IF $operation.status = "pending"
                    OR ($operation.status = "review" AND $operation.reason = NONE) {
                    UPDATE $operation SET
                        status = "review",
                        events = $events,
                        updatedAt = time::now();
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("eventId", eventId ?? "")
            .addParameter("hasEventId", eventId !== undefined)
            .execute()
    }

    async getRefundOperation(operationId: string): Promise<RefundContext> {
        const operation = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.kind != "voluntary_refund" {
                    fn::http(404, "Refund operation not found.");
                };
                LET $targetType = record::tb($operation.target);
                IF $targetType NOT IN ["checkout", "subscriptionInvoice"] {
                    fn::http(500, "Refund operation has an invalid target record.");
                };
                IF $targetType = "checkout" {
                    RETURN {
                        id: $operation.id,
                        kind: $operation.kind,
                        target: $operation.target,
                        targetType: "checkout",
                        status: $operation.status,
                        reason: $operation.reason,
                        owner: $operation.target.user.{ id, name, tokens },
                        amount: $operation.target.total,
                        currency: $operation.target.currency,
                        reservedTokens: IF $operation.debitAppliedAt = NONE THEN 0 ELSE
                            math::sum($operation.target.items
                                .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                                .map(|$item| $item.fulfillment.tokens * $item.quantity))
                        END,
                        providerResourceId: $operation.providerResourceId,
                        providerSessionId: $operation.target.provider.sessionId,
                        createdAt: $operation.createdAt,
                        updatedAt: $operation.updatedAt
                    };
                };
                RETURN {
                    id: $operation.id,
                    kind: $operation.kind,
                    target: $operation.target,
                    targetType: "subscriptionInvoice",
                    status: $operation.status,
                    reason: $operation.reason,
                    owner: $operation.target.subscription.checkout.user.{ id, name, tokens },
                    amount: $operation.target.amount,
                    currency: $operation.target.currency,
                    reservedTokens: IF $operation.debitAppliedAt = NONE THEN 0 ELSE
                        (SELECT VALUE details.tokens
                            FROM ONLY subscriptionBenefit
                            WHERE invoice = $operation.target
                            AND type = "token_stipend"
                            AND status = "applied"
                            LIMIT 1) ?? 0
                    END,
                    providerResourceId: $operation.providerResourceId,
                    providerInvoiceId: $operation.target.provider.invoiceId,
                    providerSubscriptionId: $operation.target.subscription.checkout.provider.subscriptionId,
                    createdAt: $operation.createdAt,
                    updatedAt: $operation.updatedAt
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .queryValue<RefundContext>()

        return {
            ...operation,
            reason: operation.reason ?? undefined,
            providerResourceId: operation.providerResourceId ?? undefined,
            providerSessionId: operation.providerSessionId ?? undefined,
            providerInvoiceId: operation.providerInvoiceId ?? undefined,
        }
    }

    private async reserveCheckoutRefund(targetId: string, actorId: string, admin: boolean): Promise<RefundContext> {
        const { id: operationId } = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($actor) OR !record::exists($checkout) {
                    fn::http(404, "Refund target not found.");
                };
                IF $admin AND !($actor.roles CONTAINS "admin") {
                    fn::http(403, "Administrator access is required.");
                };
                IF !$admin AND $checkout.user != $actor {
                    fn::http(404, "Refund target not found.");
                };
                IF $checkout.mode != "payment"
                    OR $checkout.status != "complete" OR $checkout.completedAt = NONE
                    OR $checkout.completedAt < time::now() - 48h {
                    fn::http(409, "This Checkout is not eligible for a refund.");
                };
                IF !record::exists($checkout.user) {
                    fn::http(404, "Refund owner not found.");
                };

                LET $existing = (
                    SELECT id, status
                    FROM ONLY paymentAdjustment
                    WHERE target = $checkout
                    AND kind = "voluntary_refund"
                    LIMIT 1
                );
                IF $existing != NONE {
                    IF $existing.status NOT IN ["pending", "completed", "review"] {
                        fn::http(409, "A refund operation already exists for this Checkout.");
                    };
                    RETURN { id: $existing.id };
                };

                LET $creditedTokens = math::sum(
                    $checkout.items
                        .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                        .map(|$item| $item.fulfillment.tokens * $item.quantity)
                );
                IF $checkout.user.tokens < $creditedTokens {
                    fn::http(409, "The wallet cannot cover the full credited token amount.");
                };
                IF (SELECT VALUE id FROM ONLY paymentAdjustment
                    WHERE target = $checkout AND kind = "provider_adjustment") != NONE {
                    fn::http(409, "This payment has a provider adjustment that must be resolved first.");
                };
                IF $creditedTokens > 0 {
                    UPDATE $checkout.user SET tokens -= $creditedTokens;
                };
                LET $operation = CREATE ONLY paymentAdjustment SET
                    kind = "voluntary_refund",
                    target = $checkout,
                    events = [],
                    status = "pending",
                    debitAppliedAt = IF $creditedTokens > 0 THEN time::now() ELSE NONE END;
                CREATE ONLY paymentHistory SET
                    actor = $actor,
                    target = $operation.id,
                    action = "payment.refund.reserved",
                    details = { tokens: $creditedTokens, amount: $checkout.total, currency: $checkout.currency };
                RETURN { id: $operation.id };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("checkout", targetId)
            .addParameter("admin", admin)
            .queryValue<{ id: string }>()

        return await this.getRefundOperation(operationId)
    }

    private async reserveInvoiceRefund(targetId: string, actorId: string, admin: boolean): Promise<RefundContext> {
        const { id: operationId } = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($actor) OR !record::exists($invoice) {
                    fn::http(404, "Refund target not found.");
                };
                IF $admin AND !($actor.roles CONTAINS "admin") {
                    fn::http(403, "Administrator access is required.");
                };
                IF !record::exists($invoice.subscription) OR !record::exists($invoice.subscription.checkout)
                    OR !record::exists($invoice.subscription.checkout.user) {
                    fn::http(404, "Refund owner not found.");
                };
                IF !$admin AND $invoice.subscription.checkout.user != $actor {
                    fn::http(404, "Refund target not found.");
                };
                IF $invoice.status != "paid" OR $invoice.paidAt = NONE
                    OR $invoice.paidAt < time::now() - 48h {
                    fn::http(409, "This membership Invoice is not eligible for a refund.");
                };

                LET $existing = (
                    SELECT id, status
                    FROM ONLY paymentAdjustment
                    WHERE target = $invoice
                    AND kind = "voluntary_refund"
                    LIMIT 1
                );
                IF $existing != NONE {
                    IF $existing.status NOT IN ["pending", "completed", "review"] {
                        fn::http(409, "A refund operation already exists for this Invoice.");
                    };
                    RETURN { id: $existing.id };
                };
                IF (SELECT VALUE id FROM ONLY paymentAdjustment
                    WHERE target = $invoice AND kind = "provider_adjustment") != NONE {
                    fn::http(409, "This payment has a provider adjustment that must be resolved first.");
                };
                LET $benefit = (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice
                    AND type = "token_stipend"
                    LIMIT 1
                );
                LET $creditedTokens = IF $benefit.status = "applied" THEN $benefit.details.tokens ELSE 0 END;
                IF $invoice.subscription.checkout.user.tokens < $creditedTokens {
                    fn::http(409, "The wallet cannot cover the full credited token amount.");
                };
                IF $creditedTokens > 0 {
                    UPDATE $invoice.subscription.checkout.user SET tokens -= $creditedTokens;
                };
                LET $operation = CREATE ONLY paymentAdjustment SET
                    kind = "voluntary_refund",
                    target = $invoice,
                    events = [],
                    status = "pending",
                    debitAppliedAt = IF $creditedTokens > 0 THEN time::now() ELSE NONE END;
                CREATE ONLY paymentHistory SET
                    actor = $actor,
                    target = $operation.id,
                    action = "payment.refund.reserved",
                    details = { tokens: $creditedTokens, amount: $invoice.amount, currency: $invoice.currency };
                RETURN { id: $operation.id };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("invoice", targetId)
            .addParameter("admin", admin)
            .queryValue<{ id: string }>()

        return await this.getRefundOperation(operationId)
    }
}
