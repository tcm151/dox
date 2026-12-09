import { createError } from "h3"
import { parseRecordId } from "../../../shared/utils/records"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import type {
    PaymentAdjustmentActionReview,
    PaymentAdjustmentStatus,
    PaymentProviderConfig,
    PaymentRefundResult,
} from "@@/shared/types/payments"

export interface RefundContext extends PaymentAdjustmentActionReview {
    provider: string
    providerSessionId?: string
    providerInvoiceId?: string
    providerSubscriptionId?: string
}

export class RefundManager {
    private readonly provider: string
    private readonly currency: string

    constructor(config: PaymentProviderConfig) {
        this.provider = config.payments.provider
        this.currency = config.payments.currency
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

    async recordRefundResult(operationId: string, result: PaymentRefundResult, eventId?: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "voluntary_refund" {
                    fn::http(404, "Refund operation not found.");
                };
                LET $paymentEvent = IF !$hasEventId THEN NONE ELSE (
                    SELECT id
                    FROM ONLY paymentEvent
                    WHERE provider = $provider
                    AND event.id = $eventId
                    LIMIT 1
                ) END;
                IF $hasEventId AND $paymentEvent = NONE {
                    fn::http(404, "Payment event not found.");
                };
                LET $events = IF $paymentEvent = NONE THEN $operation.events
                    ELSE array::union($operation.events, [$paymentEvent.id])
                END;
                IF $operation.status = "completed" {
                    IF $providerResourceId != NONE AND $operation.providerResourceId != $providerResourceId {
                        fn::http(409, "The refund operation has a different provider resource.");
                    };
                    RETURN { status: "completed" };
                };
                IF $operation.status NOT IN ["pending", "provider_succeeded", "review"] {
                    fn::http(409, "The refund operation is no longer active.");
                };

                LET $owner = IF record::tb($operation.target) = "checkout"
                    THEN $operation.target.user
                    ELSE $operation.target.subscription.checkout.user
                END;
                LET $reservedTokens = IF record::tb($operation.target) = "checkout"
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

                IF $resultStatus = "failed" {
                    IF $operation.debitAppliedAt != NONE AND $owner.tokens + $reservedTokens <= $tokenBalanceLimit {
                        UPDATE $owner SET tokens += $reservedTokens;
                        UPDATE $operation SET
                            status = "failed",
                            reason = NONE,
                            events = $events,
                            providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                            debitAppliedAt = NONE,
                            updatedAt = time::now();
                        CREATE ONLY purchaseHistory SET
                            actor = NONE,
                            target = $operation,
                            action = "payment.refund.failed",
                            details = { restoredTokens: $reservedTokens, providerResourceId: $providerResourceId };
                    } ELSE IF $operation.debitAppliedAt != NONE {
                        UPDATE $operation SET
                            status = "review",
                            reason = "insufficient_balance",
                            events = $events,
                            providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                            updatedAt = time::now();
                    } ELSE {
                        UPDATE $operation SET
                            status = "failed",
                            reason = NONE,
                            events = $events,
                            providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                            updatedAt = time::now();
                    };
                    RETURN { status: $operation.status };
                };

                IF $resultStatus = "succeeded" {
                    IF record::tb($operation.target) = "checkout" {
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
                            CREATE ONLY purchaseHistory SET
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
                        resolvedAt = time::now(),
                        updatedAt = time::now();
                    CREATE ONLY purchaseHistory SET
                        actor = NONE,
                        target = $operation,
                        action = "payment.refund.completed",
                        details = { reservedTokens: $reservedTokens, providerResourceId: $providerResourceId };
                    RETURN { status: "completed" };
                };

                UPDATE $operation SET
                    status = "pending",
                    events = $events,
                    providerResourceId = $providerResourceId ?? $operation.providerResourceId,
                    updatedAt = time::now();
                RETURN { status: "pending" };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("provider", this.provider)
            .addParameter("providerResourceId", result.providerResourceId ?? null)
            .addParameter("resultStatus", result.status)
            .addParameter("eventId", eventId ?? "")
            .addParameter("hasEventId", eventId !== undefined)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryValue<{ status: PaymentAdjustmentStatus }>()
    }

    async markRefundUncertain(operationId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "voluntary_refund" {
                    fn::http(404, "Refund operation not found.");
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

    async getRefundOperation(operationId: string): Promise<RefundContext> {
        const operation = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($operation)
                    OR $operation.provider != $provider
                    OR $operation.kind != "voluntary_refund" {
                    fn::http(404, "Refund operation not found.");
                };
                IF record::tb($operation.target) = "checkout" {
                    RETURN {
                        id: $operation.id,
                        kind: $operation.kind,
                        target: $operation.target,
                        targetType: "checkout",
                        status: $operation.status,
                        reason: $operation.reason,
                        owner: {
                            id: $operation.target.user,
                            name: $operation.target.user.name,
                            tokens: $operation.target.user.tokens
                        },
                        amount: $operation.target.total,
                        currency: $operation.target.currency,
                        reservedTokens: IF $operation.debitAppliedAt = NONE THEN 0 ELSE
                            math::sum($operation.target.items
                                .filter(|$item| $item.type = "tokens" AND $item.status = "fulfilled")
                                .map(|$item| $item.fulfillment.tokens * $item.quantity))
                        END,
                        providerResourceId: $operation.providerResourceId,
                        provider: $operation.provider,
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
                    owner: {
                        id: $operation.target.subscription.checkout.user,
                        name: $operation.target.subscription.checkout.user.name,
                        tokens: $operation.target.subscription.checkout.user.tokens
                    },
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
                    provider: $operation.provider,
                    providerInvoiceId: $operation.target.provider.invoiceId,
                    providerSubscriptionId: $operation.target.subscription.checkout.provider.subscriptionId,
                    createdAt: $operation.createdAt,
                    updatedAt: $operation.updatedAt
                };
            `)
            .addTransaction()
            .addRecord("operation", operationId)
            .addParameter("provider", this.provider)
            .queryValue<RefundContext>()

        return operation
    }

    private async reserveCheckoutRefund(targetId: string, actorId: string, admin: boolean): Promise<RefundContext> {
        const parsed = parseRecordId(targetId)
        if (!parsed) throw createError({ statusCode: 400, statusMessage: "The refund Checkout ID is invalid." })
        const operationId = `paymentAdjustment:voluntary_refund_checkout_${parsed.id}`
        await new DatabaseQuery()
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
                IF $checkout.provider.id != $provider OR $checkout.mode != "payment"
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
                    WHERE provider = $provider
                    AND target = $checkout
                    AND kind = "voluntary_refund"
                    LIMIT 1
                );
                IF $existing != NONE {
                    IF $existing.status NOT IN ["pending", "provider_succeeded", "completed", "review"] {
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
                    WHERE provider = $provider AND target = $checkout AND kind = "provider_adjustment") != NONE {
                    fn::http(409, "This payment has a provider adjustment that must be resolved first.");
                };
                IF $creditedTokens > 0 {
                    UPDATE $checkout.user SET tokens -= $creditedTokens;
                };
                CREATE ONLY $operationId SET
                    provider = $provider,
                    kind = "voluntary_refund",
                    target = $checkout,
                    events = [],
                    status = "pending",
                    debitAppliedAt = IF $creditedTokens > 0 THEN time::now() ELSE NONE END;
                CREATE ONLY purchaseHistory SET
                    actor = $actor,
                    target = $operationId,
                    action = "payment.refund.reserved",
                    details = { tokens: $creditedTokens, amount: $checkout.total, currency: $checkout.currency };
                RETURN { id: $operationId };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("checkout", targetId)
            .addRecord("operationId", operationId)
            .addParameter("provider", this.provider)
            .addParameter("admin", admin)
            .queryValue<{ id: string }>()

        return await this.getRefundOperation(operationId)
    }

    private async reserveInvoiceRefund(targetId: string, actorId: string, admin: boolean): Promise<RefundContext> {
        const parsed = parseRecordId(targetId)
        if (!parsed) throw createError({ statusCode: 400, statusMessage: "The refund Invoice ID is invalid." })
        const operationId = `paymentAdjustment:voluntary_refund_subscriptionInvoice_${parsed.id}`
        await new DatabaseQuery()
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
                IF $invoice.subscription.checkout.provider.id != $provider
                    OR $invoice.status != "paid" OR $invoice.paidAt = NONE
                    OR $invoice.paidAt < time::now() - 48h {
                    fn::http(409, "This membership Invoice is not eligible for a refund.");
                };

                LET $existing = (
                    SELECT id, status
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $invoice
                    AND kind = "voluntary_refund"
                    LIMIT 1
                );
                IF $existing != NONE {
                    IF $existing.status NOT IN ["pending", "provider_succeeded", "completed", "review"] {
                        fn::http(409, "A refund operation already exists for this Invoice.");
                    };
                    RETURN { id: $existing.id };
                };
                IF (SELECT VALUE id FROM ONLY paymentAdjustment
                    WHERE provider = $provider AND target = $invoice AND kind = "provider_adjustment") != NONE {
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
                CREATE ONLY $operationId SET
                    provider = $provider,
                    kind = "voluntary_refund",
                    target = $invoice,
                    events = [],
                    status = "pending",
                    debitAppliedAt = IF $creditedTokens > 0 THEN time::now() ELSE NONE END;
                CREATE ONLY purchaseHistory SET
                    actor = $actor,
                    target = $operationId,
                    action = "payment.refund.reserved",
                    details = { tokens: $creditedTokens, amount: $invoice.amount, currency: $invoice.currency };
                RETURN { id: $operationId };
            `)
            .addTransaction()
            .addRecord("actor", actorId)
            .addRecord("invoice", targetId)
            .addRecord("operationId", operationId)
            .addParameter("provider", this.provider)
            .addParameter("admin", admin)
            .queryValue<{ id: string }>()

        return await this.getRefundOperation(operationId)
    }
}
