import { createError } from "h3"
import { parseRecordId } from "../../../shared/utils/records"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import type { User } from "@@/shared/types"
import type { PaymentAdjustment, PaymentAdjustmentResolution, PaymentAdjustmentResource, PaymentAdjustmentStatus, PaymentEvent, PaymentRefundResult } from "@@/shared/types/payments"
import type { PaymentAdjustmentReview, PaymentRecovery, ProviderAdjustmentReview } from "@@/shared/types/requests"

interface CheckoutAdjustmentReviewProjection {
    targetType: "checkout"
    owner?: Pick<User, "name" | "tokens"> | null
    currency: string
    creditedTokens: number
}

interface InvoiceAdjustmentReviewProjection {
    targetType: "subscriptionInvoice"
    owner?: Pick<User, "name" | "tokens"> | null
    currency: string
    creditedTokens: number
}

interface UnsupportedAdjustmentReviewProjection {
    targetType: "unsupported"
}

type AdjustmentReviewTargetProjection = CheckoutAdjustmentReviewProjection | InvoiceAdjustmentReviewProjection | UnsupportedAdjustmentReviewProjection

interface AdjustmentReviewRecord extends Pick<PaymentAdjustment, "id" | "target" | "reason" | "createdAt"> {
    targetReview: AdjustmentReviewTargetProjection
    latestEvidence?: AdjustmentReviewEvidence | null
}

type AdjustmentReviewEvidence = Pick<PaymentEvent, "resource">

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
    reason?: PaymentRecovery["reason"] | null
}

interface RefundOperationReviewEntry {
    createdAt: string
    recovery: Extract<PaymentRecovery, { kind: "voluntary_refund" }>
}

type RefundContext = Extract<PaymentAdjustmentReview, { kind: "voluntary_refund" }> & {
    providerSubscriptionId?: string
} & (
    | { targetType: "checkout", providerSessionId?: string, providerInvoiceId?: never }
    | {
        targetType: "subscriptionInvoice"
        providerSessionId?: never
        providerInvoiceId?: string
        subscriptionId: string
        subscriptionStatus: string
        refundActorId?: string | null
        cancelMembershipOnSuccess: boolean
    }
)

export class RefundManager {
    private readonly currency: string
    private readonly now: Date

    constructor(currency: string, now = new Date()) {
        this.currency = currency
        this.now = now
    }

    static async listRecoveryReviews(): Promise<RefundOperationReviewEntry[]> {
        const operations = await new DatabaseQuery()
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
                    ELSE fn::credited_stipend_tokens(target)
                    END AS tokenAmount,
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

        return operations.map(operation => ({
            createdAt: operation.createdAt,
            recovery: {
                owner: RefundManager.requireReviewOwner(operation.owner),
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
            },
        }))
    }

    async listProviderAdjustmentReviews(): Promise<ProviderAdjustmentReview[]> {
        const adjustments = await new DatabaseQuery()
            .addSql(`
                SELECT id, target, reason, createdAt,
                    IF record::tb(target) = "checkout" THEN {
                        IF array::any(
                            target.items.filter(|$item| $item.type = "tokens"),
                            |$item| IF type::is_number($item.fulfillment.tokens)
                                AND type::is_number($item.quantity) THEN
                                $item.fulfillment.tokens <= 0
                                OR $item.fulfillment.tokens > 9007199254740991
                                OR $item.fulfillment.tokens != math::floor($item.fulfillment.tokens)
                                OR $item.quantity <= 0
                                OR $item.quantity > 9007199254740991
                                OR $item.quantity != math::floor($item.quantity)
                            ELSE true END
                        ) {
                            fn::http(500, "The stored token Checkout item has invalid fulfillment details.");
                        };
                        {
                            targetType: "checkout",
                            owner: target.user.{ name, tokens },
                            currency: target.currency,
                            creditedTokens: math::sum(
                                target.items
                                    .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                                    .map(|$item| $item.fulfillment.tokens * $item.quantity)
                            ) ?? 0
                        }
                    } ELSE IF record::tb(target) = "subscriptionInvoice" THEN {
                        {
                            targetType: "subscriptionInvoice",
                            owner: target.subscription.checkout.user.{ name, tokens },
                            currency: target.currency,
                            creditedTokens: fn::credited_stipend_tokens(target)
                        }
                    } ELSE {
                        { targetType: "unsupported" }
                    } END AS targetReview,
                    (
                        SELECT resource
                        FROM ONLY paymentEvent
                        WHERE id IN $parent.events
                        ORDER BY receivedAt DESC
                        LIMIT 1
                    ) AS latestEvidence
                FROM paymentAdjustment
                WHERE kind = "provider_adjustment"
                AND status = "review"
                ORDER BY createdAt DESC;
            `)
            .queryAll<AdjustmentReviewRecord>()

        if (adjustments.length === 0) return []

        return adjustments.map((adjustment) => {
            switch (adjustment.targetReview.targetType) {
                case "checkout":
                    return RefundManager.toCheckoutReview(adjustment, adjustment.targetReview)
                case "subscriptionInvoice":
                    return RefundManager.toInvoiceReview(adjustment, adjustment.targetReview)
                case "unsupported":
                    throw createError({
                        statusCode: 500,
                        statusMessage: "A payment adjustment has an invalid target record.",
                    })
            }
        })
    }

    async reserveRefund(targetId: string, actorId: string, admin = false, cancelMembershipOnSuccess = false): Promise<RefundContext> {
        const target = parseRecordId(targetId)
        if (!target || (target.table !== "checkout" && target.table !== "subscriptionInvoice")) {
            throw createError({ statusCode: 400, statusMessage: "The refund target is invalid." })
        }

        return target.table === "checkout"
            ? await this.reserveCheckoutRefund(targetId, actorId, admin)
            : await this.reserveInvoiceRefund(targetId, actorId, admin, cancelMembershipOnSuccess)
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
                    ELSE fn::credited_stipend_tokens($operation.target)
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

    async getRefundOperationForTarget(targetId: string): Promise<RefundContext | undefined> {
        const operation = await new DatabaseQuery()
            .addSql(`
                SELECT id
                FROM ONLY paymentAdjustment
                WHERE target = $target
                AND kind = "voluntary_refund"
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
                LET $refundRequest = $operation.history[WHERE $this.action = "payment.refund.reserved"].first();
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
                        fn::credited_stipend_tokens($operation.target)
                    END,
                    providerResourceId: $operation.providerResourceId,
                    providerInvoiceId: $operation.target.provider.invoiceId,
                    providerSubscriptionId: $operation.target.subscription.checkout.provider.subscriptionId,
                    subscriptionId: $operation.target.subscription.id,
                    subscriptionStatus: $operation.target.subscription.status,
                    refundActorId: IF $refundRequest = NONE THEN NONE ELSE $refundRequest.actor END,
                    cancelMembershipOnSuccess: IF $refundRequest = NONE THEN false
                        ELSE $refundRequest.details.cancelMembershipOnSuccess ?? false END,
                    createdAt: $operation.createdAt,
                    updatedAt: $operation.updatedAt
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .queryValue<RefundContext>()

        return operation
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
                    OR $checkout.completedAt < $now - 48h {
                    fn::http(409, "This Checkout is not eligible for a refund.");
                };
                IF !record::exists($checkout.user) {
                    fn::http(404, "Refund owner not found.");
                };

                LET $existing = $checkout.adjustments[WHERE $this.kind = "voluntary_refund"].first();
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
                IF $checkout.adjustments[WHERE $this.kind = "provider_adjustment"].first() != NONE {
                    fn::http(409, "This payment has a provider adjustment that must be resolved first.");
                };
                LET $operation = fn::reserve_voluntary_refund($checkout, $actor, $creditedTokens, {
                    tokens: $creditedTokens,
                    amount: $checkout.total,
                    currency: $checkout.currency
                });
                RETURN { id: $operation.id };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("checkout", targetId)
            .addParameter("admin", admin)
            .addParameter("now", this.now)
            .queryValue<{ id: string }>()

        return await this.getRefundOperation(operationId)
    }

    private async reserveInvoiceRefund(targetId: string, actorId: string, admin: boolean, cancelMembershipOnSuccess: boolean): Promise<RefundContext> {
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

                LET $existing = $invoice.adjustments[WHERE $this.kind = "voluntary_refund"].first();
                IF $existing != NONE {
                    IF $existing.status NOT IN ["pending", "completed", "review"] {
                        fn::http(409, "A refund operation already exists for this Invoice.");
                    };
                    RETURN { id: $existing.id };
                };
                LET $latestInvoice = (
                    SELECT VALUE id
                    FROM ONLY $invoice.subscription.invoices
                    ORDER BY periodStart DESC, createdAt DESC, id DESC
                    LIMIT 1
                );
                LET $existingCancellation = $invoice.subscription.adjustments[WHERE $this.kind = "membership_cancellation"].first();
                IF $invoice.subscription.status != "active"
                    OR $invoice.subscription.cancelAtExpiry
                    OR $latestInvoice != $invoice
                    OR ($cancelMembershipOnSuccess AND $existingCancellation != NONE) {
                    fn::http(409, "Only the most recent Invoice for an active, uncanceled Membership can be refunded.");
                };
                IF $invoice.status != "paid" OR $invoice.paidAt = NONE
                    OR $invoice.paidAt < $now - 48h {
                    fn::http(409, "This membership Invoice is not eligible for a refund.");
                };
                LET $providerAdjustment = $invoice.adjustments[WHERE $this.kind = "provider_adjustment"].first();
                IF $providerAdjustment != NONE {
                    fn::http(409, "This payment has a provider adjustment that must be resolved first.");
                };

                LET $creditedTokens = fn::credited_stipend_tokens($invoice);
                IF $invoice.subscription.checkout.user.tokens < $creditedTokens {
                    fn::http(409, "The wallet cannot cover the full credited token amount.");
                };
                LET $operation = fn::reserve_voluntary_refund(
                    $invoice,
                    $actor,
                    $creditedTokens,
                    {
                        tokens: $creditedTokens,
                        amount: $invoice.amount,
                        currency: $invoice.currency,
                        cancelMembershipOnSuccess: $cancelMembershipOnSuccess
                    }
                );
                RETURN { id: $operation.id };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("invoice", targetId)
            .addParameter("admin", admin)
            .addParameter("cancelMembershipOnSuccess", cancelMembershipOnSuccess)
            .addParameter("now", this.now)
            .queryValue<{ id: string }>()

        return await this.getRefundOperation(operationId)
    }

    async recordCheckoutAdjustment(checkoutId: string, event: PaymentEvent["event"], resource: PaymentAdjustmentResource): Promise<void> {
        if (resource.kind === "refund" && resource.status !== "succeeded") return

        const fullRefund = resource.kind === "refund" && resource.fullRefund === true
        const reviewReason = resource.kind === "dispute" ? "dispute" : "partial_refund"

        await new DatabaseQuery()
            .addSql(`
                LET $paymentEvent = (
                    SELECT VALUE id
                    FROM ONLY paymentEvent
                    WHERE event.id = $eventId
                    LIMIT 1
                );

                IF $paymentEvent = NONE {
                    fn::http(404, "Payment event not found.");
                };
                IF !record::exists($checkout) {
                    fn::http(404, "Checkout not found.");
                };
                IF $checkout.mode != "payment" {
                    fn::http(409, "Payment adjustment does not match a token purchase Checkout.");
                };
                IF $providerSessionId != NONE AND $checkout.provider.sessionId != $providerSessionId {
                    fn::http(409, "Payment adjustment Checkout correlation does not match the stored Checkout.");
                };
                IF $checkout.currency != $currency {
                    fn::http(409, "Payment adjustment currency does not match the stored Checkout.");
                };

                LET $creditedTokens = math::sum(
                    $checkout.items
                        .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                        .map(|$item| $item.fulfillment.tokens * $item.quantity)
                );
                LET $pendingTokens = math::sum(
                    $checkout.items
                        .filter(|$item| $item.type = "tokens" AND $item.status = "pending")
                        .map(|$item| $item.fulfillment.tokens * $item.quantity)
                );
                LET $adjustment = fn::record_provider_adjustment_event($checkout, $paymentEvent, $reviewReason);
                LET $adjustmentId = $adjustment.id;

                IF !$adjustment.duplicateEvidence {
                    IF $fullRefund {
                        UPDATE $checkout SET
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
                                target = $checkout,
                                action = "tokens.canceled",
                                details = { tokens: $pendingTokens, reason: "provider_refund" };
                        };

                        IF $creditedTokens = 0 {
                            IF !$adjustment.debitAlreadyApplied {
                                UPDATE $adjustment.id SET
                                    status = "resolved",
                                    reason = NONE,
                                    resolution = "automatic_no_debit",
                                    resolvedBy = NONE,
                                    resolvedAt = time::now(),
                                    debitAppliedAt = NONE,
                                    updatedAt = time::now();
                                CREATE ONLY paymentHistory SET
                                    actor = NONE,
                                    target = $adjustmentId,
                                    action = "payment.adjustment.resolved",
                                    details = { resolution: "automatic_no_debit", tokens: 0 };
                            };
                        }
                        ELSE {
                            LET $debit = fn::apply_payment_adjustment_debit($adjustment.id, $creditedTokens, NONE);
                            IF $debit.status = "debited" {
                                UPDATE $adjustment.id SET reason = NONE;
                            };
                            IF $debit.status = "insufficient_balance" {
                                UPDATE $adjustment.id SET
                                    status = "review",
                                    reason = "insufficient_balance",
                                    resolution = NONE,
                                    resolvedBy = NONE,
                                    resolvedAt = NONE,
                                    debitAppliedAt = NONE,
                                    updatedAt = time::now();
                            };
                            IF $debit.status NOT IN ["debited", "already_debited", "insufficient_balance"] {
                                fn::http(500, "Payment adjustment debit returned an unsupported status.");
                            };
                        };
                    }
                    ELSE {
                        UPDATE $adjustment.id SET
                            status = "review",
                            reason = $reviewReason,
                            resolution = NONE,
                            resolvedBy = NONE,
                            resolvedAt = NONE,
                            debitAppliedAt = IF $adjustment.debitAlreadyApplied
                                THEN $adjustment.existingDebitAppliedAt ELSE NONE END,
                            updatedAt = time::now();
                    };
                };

                RETURN {
                    id: $adjustmentId,
                    creditedTokens: $creditedTokens,
                    pendingTokens: $pendingTokens
                };
            `)
            .addTransaction()
            .addParameter("eventId", event.id)
            .addRecord("checkout", checkoutId)
            .addParameter("providerSessionId", resource.providerSessionId ?? null)
            .addParameter("currency", resource.currency)
            .addParameter("fullRefund", fullRefund)
            .addParameter("reviewReason", reviewReason)
            .queryValue<{ id: string, creditedTokens: number, pendingTokens: number }>()
    }

    async recordInvoiceAdjustment(invoiceId: string, event: PaymentEvent["event"], resource: PaymentAdjustmentResource): Promise<void> {
        if (resource.kind === "refund" && resource.status !== "succeeded") return

        const fullRefund = resource.kind === "refund" && resource.fullRefund === true
        const reviewReason = resource.kind === "dispute" ? "dispute" : "partial_refund"

        await new DatabaseQuery()
            .addSql(`
                LET $paymentEvent = (
                    SELECT VALUE id
                    FROM ONLY paymentEvent
                    WHERE event.id = $eventId
                    LIMIT 1
                );

                IF $paymentEvent = NONE {
                    fn::http(404, "Payment event not found.");
                };
                IF !record::exists($invoice) {
                    fn::http(404, "Subscription invoice not found.");
                };
                IF $invoice.status != "paid" OR $invoice.currency != $currency {
                    fn::http(409, "Payment adjustment does not match a paid subscription invoice.");
                };
                IF !record::exists($invoice.subscription) {
                    fn::http(404, "Subscription not found.");
                };
                IF !record::exists($invoice.subscription.checkout) {
                    fn::http(404, "Membership Checkout not found.");
                };
                IF $invoice.subscription.checkout.currency != $currency {
                    fn::http(409, "Payment adjustment does not match the stored membership Checkout.");
                };
                IF !record::exists($invoice.subscription.checkout.user) {
                    fn::http(404, "Membership owner not found.");
                };

                LET $creditedTokens = fn::credited_stipend_tokens($invoice);
                LET $adjustment = fn::record_provider_adjustment_event($invoice, $paymentEvent, $reviewReason);
                LET $adjustmentId = $adjustment.id;

                IF !$adjustment.duplicateEvidence {
                    IF $fullRefund {
                        IF $creditedTokens = 0 {
                            IF !$adjustment.debitAlreadyApplied {
                                UPDATE $adjustment.id SET
                                    status = "resolved",
                                    reason = NONE,
                                    resolution = "automatic_no_debit",
                                    resolvedBy = NONE,
                                    resolvedAt = time::now(),
                                    debitAppliedAt = NONE,
                                    updatedAt = time::now();
                                CREATE ONLY paymentHistory SET
                                    actor = NONE,
                                    target = $adjustmentId,
                                    action = "payment.adjustment.resolved",
                                    details = { resolution: "automatic_no_debit", tokens: 0 };
                            };
                        }
                        ELSE {
                            LET $debit = fn::apply_payment_adjustment_debit($adjustment.id, $creditedTokens, NONE);
                            IF $debit.status = "debited" {
                                UPDATE $adjustment.id SET reason = NONE;
                            };
                            IF $debit.status = "insufficient_balance" {
                                UPDATE $adjustment.id SET
                                    status = "review",
                                    reason = "insufficient_balance",
                                    resolution = NONE,
                                    resolvedBy = NONE,
                                    resolvedAt = NONE,
                                    debitAppliedAt = NONE,
                                    updatedAt = time::now();
                            };
                            IF $debit.status NOT IN ["debited", "already_debited", "insufficient_balance"] {
                                fn::http(500, "Payment adjustment debit returned an unsupported status.");
                            };
                        };
                    }
                    ELSE {
                        UPDATE $adjustment.id SET
                            status = "review",
                            reason = $reviewReason,
                            resolution = NONE,
                            resolvedBy = NONE,
                            resolvedAt = NONE,
                            debitAppliedAt = IF $adjustment.debitAlreadyApplied
                                THEN $adjustment.existingDebitAppliedAt ELSE NONE END,
                            updatedAt = time::now();
                    };
                };

                RETURN {
                    id: $adjustmentId,
                    creditedTokens: $creditedTokens
                };
            `)
            .addTransaction()
            .addParameter("eventId", event.id)
            .addRecord("invoice", invoiceId)
            .addParameter("currency", resource.currency)
            .addParameter("fullRefund", fullRefund)
            .addParameter("reviewReason", reviewReason)
            .queryValue<{ id: string, creditedTokens: number }>()
    }

    private static toCheckoutReview(adjustment: AdjustmentReviewRecord, targetReview: CheckoutAdjustmentReviewProjection): ProviderAdjustmentReview {
        const owner = RefundManager.requireReviewOwner(targetReview.owner)
        const latestResource = RefundManager.getReviewEvidence(adjustment)
        return {
            id: adjustment.id,
            targetType: "checkout",
            owner,
            kind: latestResource.kind,
            amount: latestResource.amount,
            currency: latestResource.currency,
            creditedTokens: targetReview.creditedTokens,
            reason: adjustment.reason,
        }
    }

    private static toInvoiceReview(adjustment: AdjustmentReviewRecord, targetReview: InvoiceAdjustmentReviewProjection): ProviderAdjustmentReview {
        const owner = RefundManager.requireReviewOwner(targetReview.owner)
        const latestResource = RefundManager.getReviewEvidence(adjustment)
        return {
            id: adjustment.id,
            targetType: "subscriptionInvoice",
            owner,
            kind: latestResource.kind,
            amount: latestResource.amount,
            currency: latestResource.currency || targetReview.currency,
            creditedTokens: targetReview.creditedTokens,
            reason: adjustment.reason,
        }
    }

    private static getReviewEvidence(adjustment: AdjustmentReviewRecord): PaymentAdjustmentResource {
        const latestResource = adjustment.latestEvidence?.resource
        if (latestResource?.type !== "payment_adjustment") {
            throw createError({
                statusCode: 500,
                statusMessage: "A payment adjustment is missing normalized provider evidence.",
            })
        }
        return latestResource
    }

    async resolveWithoutTokenDebit(adjustmentId: string, adminId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($adjustment) {
                    fn::http(404, "Payment adjustment not found.");
                };
                IF $adjustment.kind != "provider_adjustment" {
                    fn::http(404, "Payment adjustment not found.");
                };
                IF $adjustment.status != "review" {
                    fn::http(409, "This payment adjustment is no longer awaiting review.");
                };

                UPDATE $adjustment SET
                    status = "resolved",
                    resolution = "admin_no_debit",
                    resolvedBy = $admin,
                    resolvedAt = time::now(),
                    updatedAt = time::now();

                CREATE ONLY paymentHistory SET
                    actor = $admin,
                    target = $adjustment,
                    action = "payment.adjustment.resolved",
                    details = { resolution: "admin_no_debit" };

                RETURN { id: $adjustment, status: "resolved" };
            `)
            .addTransaction()
            .addRecord("adjustment", adjustmentId)
            .addRecord("admin", adminId)
            .queryValue<{ id: string, status: string }>()
    }

    async debitFullTokenCredit(adjustmentId: string, adminId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($adjustment) {
                    fn::http(404, "Payment adjustment not found.");
                };
                IF $adjustment.kind != "provider_adjustment" {
                    fn::http(404, "Payment adjustment not found.");
                };
                IF $adjustment.status != "review" {
                    fn::http(409, "This payment adjustment is no longer awaiting review.");
                };
                IF $adjustment.debitAppliedAt != NONE {
                    fn::http(409, "The credited token amount has already been debited.");
                };

                IF record::tb($adjustment.target) = "checkout" {
                    IF !record::exists($adjustment.target) {
                        fn::http(404, "Payment adjustment Checkout not found.");
                    };
                    LET $creditedTokens = math::sum(
                        $adjustment.target.items.filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                            .map(|$item| $item.fulfillment.tokens * $item.quantity)
                    );
                    IF $creditedTokens = 0 {
                        fn::http(409, "There are no credited tokens to debit.");
                    };
                    LET $pendingTokens = math::sum(
                        $adjustment.target.items.filter(|$item| $item.type = "tokens" AND $item.status = "pending")
                            .map(|$item| $item.fulfillment.tokens * $item.quantity)
                    );

                    UPDATE $adjustment.target SET
                        items = array::map(items, |$item| {
                            IF $item.type = "tokens" AND $item.status = "pending" {
                                object::extend($item, { status: "canceled" })
                            } ELSE {
                                $item
                            }
                        });

                    IF $pendingTokens > 0 {
                        CREATE ONLY paymentHistory SET
                            actor = $admin,
                            target = $adjustment.target,
                            action = "tokens.canceled",
                            details = { tokens: $pendingTokens, reason: "admin_payment_adjustment" };
                    };

                    LET $debit = fn::apply_payment_adjustment_debit($adjustment, $creditedTokens, $admin);
                    IF $debit.status != "debited" {
                        IF $debit.status = "insufficient_balance" {
                            fn::http(409, "The owner's wallet cannot cover the full credited token amount.");
                        };
                        fn::http(409, "The credited token amount has already been debited.");
                    };

                    RETURN { id: $adjustment, status: "debited", tokens: $creditedTokens };
                };

                IF record::tb($adjustment.target) = "subscriptionInvoice" {
                    IF !record::exists($adjustment.target) {
                        fn::http(404, "Payment adjustment invoice not found.");
                    };
                    IF $adjustment.target.status != "paid" {
                        fn::http(409, "Only paid membership invoices can have token credits debited.");
                    };

                    LET $creditedTokens = fn::credited_stipend_tokens($adjustment.target);
                    IF $creditedTokens = 0 {
                        fn::http(409, "There are no credited tokens to debit.");
                    };
                    IF $adjustment.target.subscription.checkout.currency != $adjustment.target.currency {
                        fn::http(409, "Payment adjustment does not match the stored membership Checkout.");
                    };
                    IF !record::exists($adjustment.target.subscription.checkout.user) {
                        fn::http(404, "Membership owner not found.");
                    };
                    LET $debit = fn::apply_payment_adjustment_debit($adjustment, $creditedTokens, $admin);
                    IF $debit.status != "debited" {
                        IF $debit.status = "insufficient_balance" {
                            fn::http(409, "The owner's wallet cannot cover the full credited token amount.");
                        };
                        fn::http(409, "The credited token amount has already been debited.");
                    };
                    RETURN { id: $adjustment, status: "debited", tokens: $creditedTokens };
                };

                fn::http(409, "Payment adjustment target type is not supported.");
            `)
            .addTransaction()
            .addRecord("adjustment", adjustmentId)
            .addRecord("admin", adminId)
            .queryValue<{ id: string, status: string, tokens: number }>()
    }

    private static requireReviewOwner<T extends { name: string, tokens: number }>(owner: T | null | undefined): T {
        if (!owner) {
            throw createError({ statusCode: 500, statusMessage: "A payment operation has no owner." })
        }
        return owner
    }
}
