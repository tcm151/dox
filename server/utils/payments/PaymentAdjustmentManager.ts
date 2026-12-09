import { createError } from "h3"
import { parseRecordId } from "../../../shared/utils/records"
import type { CheckoutItem, PaymentAdjustment, PaymentAdjustmentResource, PaymentEvent, PaymentAdjustmentReview, PaymentProviderConfig } from "@@/shared/types/payments"

interface CheckoutAdjustmentReviewProjection {
    owner: PaymentAdjustmentReview["owner"]
    currency: string
    items: CheckoutItem[]
}

interface InvoiceAdjustmentReviewProjection {
    owner: PaymentAdjustmentReview["owner"]
    currency: string
    benefit?: { status: string, details?: { tokens?: number } } | null
}

export class PaymentAdjustmentManager {
    private readonly provider: string

    constructor(config: PaymentProviderConfig) {
        this.provider = config.payments.provider
    }

    async getInvoiceId(providerInvoiceId: string): Promise<string | undefined> {
        const invoice = await new DatabaseQuery()
            .addSql(`
                SELECT id
                FROM subscriptionInvoice
                WHERE provider.invoiceId = $invoiceId
                AND subscription.checkout.provider.id = $provider
                LIMIT 1;
            `)
            .addParameter("invoiceId", providerInvoiceId)
            .addParameter("provider", this.provider)
            .queryOptional<{ id: string }>()

        return invoice?.id
    }

    async getEventsForInvoice(providerInvoiceId: string): Promise<Array<Pick<PaymentEvent, "event" | "resource">>> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT event, resource
                FROM paymentEvent
                WHERE provider = $provider
                AND resource.type = "payment_adjustment"
                AND resource.invoiceId = $invoiceId
                ORDER BY receivedAt ASC;
            `)
            .addParameter("provider", this.provider)
            .addParameter("invoiceId", providerInvoiceId)
            .queryAll<Pick<PaymentEvent, "event" | "resource">>()
    }

    async getEventsForCheckout(checkoutId: string): Promise<Array<Pick<PaymentEvent, "event" | "resource">>> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT event, resource
                FROM paymentEvent
                WHERE provider = $provider
                AND checkout = $checkout
                AND resource.type = "payment_adjustment"
                ORDER BY receivedAt ASC;
            `)
            .addParameter("provider", this.provider)
            .addRecord("checkout", checkoutId)
            .queryAll<Pick<PaymentEvent, "event" | "resource">>()
    }

    async listReviews(): Promise<PaymentAdjustmentReview[]> {
        const adjustments = await new DatabaseQuery()
            .addSql(`
                SELECT id, target, events, reason, createdAt
                FROM paymentAdjustment
                WHERE provider = $provider
                AND kind = "provider_adjustment"
                AND status = "review"
                ORDER BY createdAt DESC;
            `)
            .addParameter("provider", this.provider)
            .queryAll<PaymentAdjustment>()

        const reviews: PaymentAdjustmentReview[] = []
        for (const adjustment of adjustments) {
            const target = parseRecordId(adjustment.target)
            if (!target || (target.table !== "checkout" && target.table !== "subscriptionInvoice")) {
                throw createError({
                    statusCode: 500,
                    statusMessage: "A payment adjustment has an invalid target record.",
                })
            }

            const evidence = await this.getAdjustmentEvidence(adjustment.events)
            if (target.table === "checkout") {
                reviews.push(await this.getCheckoutReview(adjustment, target.id, evidence.resource, evidence.eventIds))
            }
            else {
                reviews.push(await this.getInvoiceReview(adjustment, target.id, evidence.resource, evidence.eventIds))
            }
        }

        return reviews
    }

    async resolveWithoutDebit(adjustmentId: string, adminId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($adjustment) {
                    fn::http(404, "Payment adjustment not found.");
                };
                IF $adjustment.provider != $provider {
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

                CREATE ONLY purchaseHistory SET
                    actor = $admin,
                    target = $adjustment,
                    action = "payment.adjustment.resolved",
                    details = { resolution: "admin_no_debit" };

                RETURN { id: $adjustment, status: "resolved" };
            `)
            .addTransaction()
            .addRecord("adjustment", adjustmentId)
            .addRecord("admin", adminId)
            .addParameter("provider", this.provider)
            .queryValue<{ id: string, status: string }>()
    }

    async debitFullCredit(adjustmentId: string, adminId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($adjustment) {
                    fn::http(404, "Payment adjustment not found.");
                };
                IF $adjustment.provider != $provider {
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
                    IF $adjustment.target.user.tokens < $creditedTokens {
                        fn::http(409, "The owner's wallet cannot cover the full credited token amount.");
                    };
                    LET $walletTokensBefore = $adjustment.target.user.tokens;
                    LET $pendingTokens = math::sum(
                        $adjustment.target.items
                            .filter(|$item| $item.type = "tokens" AND $item.status = "pending")
                            .map(|$item| $item.fulfillment.tokens * $item.quantity)
                    );
                    UPDATE $adjustment.target.user SET
                        tokens -= $creditedTokens;
                    
                    UPDATE $adjustment.target SET
                        items = array::map(items, |$item| {
                            IF $item.type = "tokens" AND $item.status = "pending" {
                                object::extend($item, { status: "canceled" })
                            } ELSE {
                                $item
                            }
                        });
                    
                    UPDATE $adjustment SET
                        status = "debited",
                        resolution = "admin_debit",
                        resolvedBy = $admin,
                        resolvedAt = time::now(),
                        debitAppliedAt = time::now(),
                        updatedAt = time::now();

                    IF $pendingTokens > 0 {
                        CREATE ONLY purchaseHistory SET
                            actor = $admin,
                            target = $adjustment.target,
                            action = "tokens.canceled",
                            details = { tokens: $pendingTokens, reason: "admin_payment_adjustment" };
                    };
                    CREATE ONLY purchaseHistory SET
                        actor = $admin,
                        target = $adjustment,
                        action = "payment.adjustment.debited",
                        details = {
                            resolution: "admin_debit",
                            tokens: $creditedTokens,
                            walletTokens: $walletTokensBefore - $creditedTokens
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
                    LET $benefit = (
                        SELECT status, details
                        FROM ONLY subscriptionBenefit
                        WHERE invoice = $adjustment.target
                        AND type = "token_stipend"
                        LIMIT 1
                    );
                    LET $creditedTokens = IF $benefit.status = "applied" THEN $benefit.details.tokens ELSE 0 END;
                    IF $creditedTokens = 0 {
                        fn::http(409, "There are no credited tokens to debit.");
                    };
                    IF $adjustment.target.subscription.checkout.provider.id != $provider
                        OR $adjustment.target.subscription.checkout.currency != $adjustment.target.currency {
                        fn::http(409, "Payment adjustment does not match the stored membership Checkout.");
                    };
                    IF !record::exists($adjustment.target.subscription.checkout.user) {
                        fn::http(404, "Membership owner not found.");
                    };
                    IF $adjustment.target.subscription.checkout.user.tokens < $creditedTokens {
                        fn::http(409, "The owner's wallet cannot cover the full credited token amount.");
                    };
                    LET $walletTokensBefore = $adjustment.target.subscription.checkout.user.tokens;
                    
                    UPDATE $adjustment.target.subscription.checkout.user
                        SET tokens -= $creditedTokens;
                    
                    UPDATE $adjustment SET
                        status = "debited",
                        resolution = "admin_debit",
                        resolvedBy = $admin,
                        resolvedAt = time::now(),
                        debitAppliedAt = time::now(),
                        updatedAt = time::now();

                    CREATE ONLY purchaseHistory SET
                        actor = $admin,
                        target = $adjustment,
                        action = "payment.adjustment.debited",
                        details = {
                            resolution: "admin_debit",
                            tokens: $creditedTokens,
                            walletTokens: $walletTokensBefore - $creditedTokens
                        };
                    RETURN { id: $adjustment, status: "debited", tokens: $creditedTokens };
                };

                fn::http(409, "Payment adjustment target type is not supported.");
            `)
            .addTransaction()
            .addRecord("adjustment", adjustmentId)
            .addRecord("admin", adminId)
            .addParameter("provider", this.provider)
            .queryValue<{ id: string, status: string, tokens: number }>()
    }

    async recordCheckoutAdjustment(checkoutId: string, event: PaymentEvent["event"], resource: PaymentAdjustmentResource): Promise<void> {
        if (resource.kind === "refund" && resource.status !== "succeeded") return

        const fullRefund = resource.kind === "refund" && resource.fullRefund === true
        const reviewReason = resource.kind === "dispute" ? "dispute" : "partial_refund"
        const newAdjustmentId = PaymentAdjustmentManager.getAdjustmentRecordId(checkoutId, "checkout")

        await new DatabaseQuery()
            .addSql(`
                LET $paymentEvent = (
                    SELECT id
                    FROM ONLY paymentEvent
                    WHERE provider = $provider
                    AND event.id = $eventId
                    LIMIT 1
                );
                IF $paymentEvent = NONE {
                    fn::http(404, "Payment event not found.");
                };

                IF !record::exists($checkout) {
                    fn::http(404, "Checkout not found.");
                };
                IF $checkout.provider.id != $provider OR $checkout.mode != "payment" {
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
                LET $existing = (
                    SELECT id, status, events, reason, resolution, resolvedBy, resolvedAt, debitAppliedAt, createdAt, updatedAt
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $checkout
                    AND kind = "provider_adjustment"
                    LIMIT 1
                );
                LET $duplicateEvidence = IF $existing = NONE THEN false ELSE
                    array::any($existing.events, |$linkedEvent| $linkedEvent = $paymentEvent.id)
                END;
                LET $debitAlreadyApplied = IF $existing = NONE THEN false ELSE
                    $existing.debitAppliedAt != NONE
                END;
                LET $adjustmentId = $existing.id ?? $newAdjustmentId;
                LET $adjustment = (
                    UPSERT ONLY $adjustmentId SET
                        provider = $provider,
                        kind = "provider_adjustment",
                        target = $checkout,
                        events = array::union($existing.events ?? [], [$paymentEvent.id]),
                        status = $existing.status ?? "review",
                        reason = $existing.reason ?? $reviewReason,
                        resolution = $existing.resolution,
                        resolvedBy = $existing.resolvedBy,
                        resolvedAt = $existing.resolvedAt,
                        debitAppliedAt = $existing.debitAppliedAt,
                        createdAt = $existing.createdAt ?? time::now(),
                        updatedAt = $existing.updatedAt
                );

                IF $existing != NONE AND $duplicateEvidence = false {
                    UPDATE $adjustment.id SET updatedAt = time::now();
                };

                IF $existing = NONE OR !$duplicateEvidence {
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
                            CREATE ONLY purchaseHistory SET
                                actor = NONE,
                                target = $checkout,
                                action = "tokens.canceled",
                                details = { tokens: $pendingTokens, reason: "provider_refund" };
                        };

                        IF !$debitAlreadyApplied {
                            IF $creditedTokens = 0 {
                                UPDATE $adjustment.id SET
                                    status = "resolved",
                                    reason = NONE,
                                    resolution = "automatic_no_debit",
                                    resolvedBy = NONE,
                                    resolvedAt = time::now(),
                                    debitAppliedAt = NONE,
                                    updatedAt = time::now();
                                CREATE ONLY purchaseHistory SET
                                    actor = NONE,
                                    target = $adjustmentId,
                                    action = "payment.adjustment.resolved",
                                    details = { resolution: "automatic_no_debit", tokens: 0 };
                            } ELSE {
                                IF $checkout.user.tokens >= $creditedTokens {
                                    LET $walletTokensBefore = $checkout.user.tokens;
                                    UPDATE $checkout.user SET tokens -= $creditedTokens;
                                    UPDATE $adjustment.id SET
                                        status = "debited",
                                        reason = NONE,
                                        resolution = "automatic_debit",
                                        resolvedBy = NONE,
                                        resolvedAt = time::now(),
                                        debitAppliedAt = time::now(),
                                        updatedAt = time::now();
                                    CREATE ONLY purchaseHistory SET
                                        actor = NONE,
                                        target = $adjustmentId,
                                        action = "payment.adjustment.debited",
                                        details = {
                                            resolution: "automatic_debit",
                                            tokens: $creditedTokens,
                                            walletTokens: $walletTokensBefore - $creditedTokens
                                        };
                                } ELSE {
                                    UPDATE $adjustment.id SET
                                        status = "review",
                                        reason = "insufficient_balance",
                                        resolution = NONE,
                                        resolvedBy = NONE,
                                        resolvedAt = NONE,
                                        debitAppliedAt = NONE,
                                        updatedAt = time::now();
                                };
                            };
                        };
                    } ELSE {
                        UPDATE $adjustment.id SET
                            status = "review",
                            reason = $reviewReason,
                            resolution = NONE,
                            resolvedBy = NONE,
                            resolvedAt = NONE,
                            debitAppliedAt = IF $debitAlreadyApplied THEN $existing.debitAppliedAt ELSE NONE END,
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
            .addParameter("provider", this.provider)
            .addParameter("eventId", event.id)
            .addRecord("checkout", checkoutId)
            .addRecord("newAdjustmentId", newAdjustmentId)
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
        const newAdjustmentId = PaymentAdjustmentManager.getAdjustmentRecordId(invoiceId, "subscriptionInvoice")

        await new DatabaseQuery()
            .addSql(`
                LET $paymentEvent = (
                    SELECT id
                    FROM ONLY paymentEvent
                    WHERE provider = $provider
                    AND event.id = $eventId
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
                IF $invoice.subscription.checkout.provider.id != $provider
                    OR $invoice.subscription.checkout.currency != $currency {
                    fn::http(409, "Payment adjustment does not match the stored membership Checkout.");
                };
                IF !record::exists($invoice.subscription.checkout.user) {
                    fn::http(404, "Membership owner not found.");
                };
                LET $benefit = (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice
                    AND type = "token_stipend"
                    LIMIT 1
                );
                LET $creditedTokens = IF $benefit.status = "applied" THEN $benefit.details.tokens ELSE 0 END;
                LET $existing = (
                    SELECT id, status, events, reason, resolution, resolvedBy, resolvedAt, debitAppliedAt, createdAt, updatedAt
                    FROM ONLY paymentAdjustment
                    WHERE provider = $provider
                    AND target = $invoice
                    AND kind = "provider_adjustment"
                    LIMIT 1
                );
                LET $duplicateEvidence = IF $existing = NONE THEN false ELSE
                    array::any($existing.events, |$linkedEvent| $linkedEvent = $paymentEvent.id)
                END;
                LET $debitAlreadyApplied = IF $existing = NONE THEN false ELSE
                    $existing.debitAppliedAt != NONE
                END;
                LET $adjustmentId = $existing.id ?? $newAdjustmentId;
                LET $adjustment = (
                    UPSERT ONLY $adjustmentId SET
                        provider = $provider,
                        kind = "provider_adjustment",
                        target = $invoice,
                        events = array::union($existing.events ?? [], [$paymentEvent.id]),
                        status = $existing.status ?? "review",
                        reason = $existing.reason ?? $reviewReason,
                        resolution = $existing.resolution,
                        resolvedBy = $existing.resolvedBy,
                        resolvedAt = $existing.resolvedAt,
                        debitAppliedAt = $existing.debitAppliedAt,
                        createdAt = $existing.createdAt ?? time::now(),
                        updatedAt = $existing.updatedAt
                );

                IF $existing != NONE AND $duplicateEvidence = false {
                    UPDATE $adjustment.id SET updatedAt = time::now();
                };

                IF $existing = NONE OR !$duplicateEvidence {
                    IF $fullRefund {
                        IF !$debitAlreadyApplied {
                            IF $creditedTokens = 0 {
                                UPDATE $adjustment.id SET
                                    status = "resolved",
                                    reason = NONE,
                                    resolution = "automatic_no_debit",
                                    resolvedBy = NONE,
                                    resolvedAt = time::now(),
                                    debitAppliedAt = NONE,
                                    updatedAt = time::now();
                                CREATE ONLY purchaseHistory SET
                                    actor = NONE,
                                    target = $adjustmentId,
                                    action = "payment.adjustment.resolved",
                                    details = { resolution: "automatic_no_debit", tokens: 0 };
                            } ELSE {
                                IF $invoice.subscription.checkout.user.tokens >= $creditedTokens {
                                    LET $walletTokensBefore = $invoice.subscription.checkout.user.tokens;
                                    UPDATE $invoice.subscription.checkout.user SET tokens -= $creditedTokens;
                                    UPDATE $adjustment.id SET
                                        status = "debited",
                                        reason = NONE,
                                        resolution = "automatic_debit",
                                        resolvedBy = NONE,
                                        resolvedAt = time::now(),
                                        debitAppliedAt = time::now(),
                                        updatedAt = time::now();
                                    CREATE ONLY purchaseHistory SET
                                        actor = NONE,
                                        target = $adjustmentId,
                                        action = "payment.adjustment.debited",
                                        details = {
                                            resolution: "automatic_debit",
                                            tokens: $creditedTokens,
                                            walletTokens: $walletTokensBefore - $creditedTokens
                                        };
                                } ELSE {
                                    UPDATE $adjustment.id SET
                                        status = "review",
                                        reason = "insufficient_balance",
                                        resolution = NONE,
                                        resolvedBy = NONE,
                                        resolvedAt = NONE,
                                        debitAppliedAt = NONE,
                                        updatedAt = time::now();
                                };
                            };
                        };
                    } ELSE {
                        UPDATE $adjustment.id SET
                            status = "review",
                            reason = $reviewReason,
                            resolution = NONE,
                            resolvedBy = NONE,
                            resolvedAt = NONE,
                            debitAppliedAt = IF $debitAlreadyApplied THEN $existing.debitAppliedAt ELSE NONE END,
                            updatedAt = time::now();
                    };
                };

                RETURN {
                    id: $adjustmentId,
                    creditedTokens: $creditedTokens
                };
            `)
            .addTransaction()
            .addParameter("provider", this.provider)
            .addParameter("eventId", event.id)
            .addRecord("invoice", invoiceId)
            .addRecord("newAdjustmentId", newAdjustmentId)
            .addParameter("currency", resource.currency)
            .addParameter("fullRefund", fullRefund)
            .addParameter("reviewReason", reviewReason)
            .queryValue<{ id: string, creditedTokens: number }>()
    }

    private async getAdjustmentEvidence(events: PaymentAdjustment["events"]): Promise<{ resource: PaymentAdjustmentResource, eventIds: string[] }> {
        const rows = await new DatabaseQuery()
            .addSql(`
                SELECT event, resource
                FROM paymentEvent
                WHERE id IN $events
                ORDER BY receivedAt DESC
            `)
            .addRecords("events", events)
            .queryAll<Pick<PaymentEvent, "event" | "resource">>()
        const latest = rows[0]
        if (latest?.resource?.type !== "payment_adjustment") {
            throw createError({
                statusCode: 500,
                statusMessage: "A payment adjustment is missing normalized provider evidence.",
            })
        }
        return {
            resource: latest.resource,
            eventIds: rows.map(row => row.event.id),
        }
    }

    private async getCheckoutReview(adjustment: PaymentAdjustment, targetId: string, resource: PaymentAdjustmentResource, eventIds: string[]): Promise<PaymentAdjustmentReview> {
        const checkout = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "Payment adjustment Checkout not found.");
                };
                IF !record::exists($target.user) {
                    fn::http(404, "Payment adjustment owner not found.");
                };
                RETURN {
                    owner: {
                        id: $target.user, name:
                        $target.user.name,
                        tokens: $target.user.tokens
                    },
                    currency: $target.currency,
                    items: $target.items
                };
            `)
            .addTransaction()
            .addRecord("target", `checkout:${targetId}`)
            .queryValue<CheckoutAdjustmentReviewProjection>()

        const tokenAmounts = PaymentAdjustmentManager.getCheckoutTokenAmounts(checkout.items)

        return {
            id: adjustment.id,
            target: adjustment.target,
            targetType: "checkout",
            owner: checkout.owner,
            kind: resource.kind,
            amount: resource.amount,
            currency: resource.currency,
            creditedTokens: tokenAmounts.credited,
            pendingTokens: tokenAmounts.pending,
            eventIds,
            reason: adjustment.reason,
            createdAt: adjustment.createdAt,
        }
    }

    private async getInvoiceReview(adjustment: PaymentAdjustment, targetId: string, resource: PaymentAdjustmentResource, eventIds: string[]): Promise<PaymentAdjustmentReview> {
        const invoice = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "Payment adjustment invoice not found.");
                };
                IF !record::exists($target.subscription) {
                    fn::http(404, "Membership subscription not found.");
                };
                IF !record::exists($target.subscription.checkout) {
                    fn::http(404, "Membership Checkout not found.");
                };
                IF !record::exists($target.subscription.checkout.user) {
                    fn::http(404, "Payment adjustment owner not found.");
                };
                
                LET $benefit = (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $target
                    AND type = "token_stipend"
                    LIMIT 1
                );

                RETURN {
                    owner: {
                        id: $target.subscription.checkout.user,
                        name: $target.subscription.checkout.user.name,
                        tokens: $target.subscription.checkout.user.tokens
                    },
                    currency: $target.currency,
                    benefit: $benefit
                };
            `)
            .addTransaction()
            .addRecord("target", `subscriptionInvoice:${targetId}`)
            .queryValue<InvoiceAdjustmentReviewProjection>()

        const creditedTokens = invoice.benefit?.status === "applied" ? invoice.benefit?.details?.tokens ?? 0 : 0

        return {
            id: adjustment.id,
            target: adjustment.target,
            targetType: "subscriptionInvoice",
            owner: invoice.owner,
            kind: resource.kind,
            amount: resource.amount,
            currency: resource.currency || invoice.currency,
            creditedTokens,
            pendingTokens: invoice.benefit?.status === "pending" ? invoice.benefit?.details?.tokens ?? 0 : 0,
            eventIds,
            reason: adjustment.reason,
            createdAt: adjustment.createdAt,
        }
    }

    private static getCheckoutTokenAmounts(items: CheckoutItem[]): { credited: number, pending: number } {
        return items.reduce((totals, item) => {
            if (item.type !== "tokens") return totals
            const tokens = item.fulfillment?.tokens
            if (typeof tokens !== "number" || !Number.isSafeInteger(tokens) || tokens <= 0
                || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
                throw createError({
                    statusCode: 500,
                    statusMessage: "The stored token Checkout item has invalid fulfillment details.",
                })
            }
            if (item.status === "fulfilled") totals.credited += tokens * item.quantity
            if (item.status === "pending") totals.pending += tokens * item.quantity
            return totals
        }, { credited: 0, pending: 0 })
    }

    private static getAdjustmentRecordId(targetId: string, table: "checkout" | "subscriptionInvoice"): string {
        const target = parseRecordId(targetId)
        if (!target || target.table !== table) {
            throw createError({
                statusCode: 500,
                statusMessage: "The payment adjustment target ID is invalid.",
            })
        }
        return `paymentAdjustment:${table}_${target.id}`
    }
}
