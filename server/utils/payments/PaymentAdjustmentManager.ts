import { createError } from "h3"
import type { User } from "@@/shared/types"
import type { PaymentAdjustment, PaymentAdjustmentResource, PaymentEvent, PaymentAdjustmentReview, TokenStipendBenefit } from "@@/shared/types/payments"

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
    benefit?: Pick<TokenStipendBenefit, "status" | "details"> | null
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

export class PaymentAdjustmentManager {
    // TODO this is an abomindation that needs to be dealt with
    async listReviews(): Promise<PaymentAdjustmentReview[]> {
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
                            benefit: (
                                SELECT status, details
                                FROM ONLY subscriptionBenefit
                                WHERE invoice = $parent.target
                                AND type = "token_stipend"
                                LIMIT 1
                            )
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
                    return PaymentAdjustmentManager.toCheckoutReview(adjustment, adjustment.targetReview)
                case "subscriptionInvoice":
                    return PaymentAdjustmentManager.toInvoiceReview(adjustment, adjustment.targetReview)
                case "unsupported":
                    throw createError({
                        statusCode: 500,
                        statusMessage: "A payment adjustment has an invalid target record.",
                    })
            }
        })
    }

    private static toCheckoutReview(adjustment: AdjustmentReviewRecord, targetReview: CheckoutAdjustmentReviewProjection): PaymentAdjustmentReview {
        const owner = PaymentAdjustmentManager.requireReviewOwner(targetReview.owner)
        const latestResource = PaymentAdjustmentManager.getReviewEvidence(adjustment)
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

    private static toInvoiceReview(adjustment: AdjustmentReviewRecord, targetReview: InvoiceAdjustmentReviewProjection): PaymentAdjustmentReview {
        const owner = PaymentAdjustmentManager.requireReviewOwner(targetReview.owner)
        const latestResource = PaymentAdjustmentManager.getReviewEvidence(adjustment)
        const benefit = targetReview.benefit
        return {
            id: adjustment.id,
            targetType: "subscriptionInvoice",
            owner,
            kind: latestResource.kind,
            amount: latestResource.amount,
            currency: latestResource.currency || targetReview.currency,
            creditedTokens: benefit?.status === "applied" ? benefit.details?.tokens ?? 0 : 0,
            reason: adjustment.reason,
        }
    }

    private static requireReviewOwner(owner: Pick<User, "name" | "tokens"> | null | undefined): Pick<User, "name" | "tokens"> {
        if (!owner) {
            throw createError({
                statusCode: 404,
                statusMessage: "Payment adjustment target or owner not found.",
            })
        }
        return owner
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

    async resolveWithoutDebit(adjustmentId: string, adminId: string): Promise<void> {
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

    // TODO need to revist based on checkout vs subscriptionInvoice
    async debitFullCredit(adjustmentId: string, adminId: string): Promise<void> {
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
                LET $existing = (
                    SELECT id, events, debitAppliedAt
                    FROM ONLY paymentAdjustment
                    WHERE target = $checkout
                    AND kind = "provider_adjustment"
                    LIMIT 1
                );

                LET $duplicateEvidence = IF $existing = NONE THEN false ELSE
                    array::any($existing.events, |$linkedEvent| $linkedEvent = $paymentEvent)
                END;
                LET $debitAlreadyApplied = IF $existing = NONE THEN false ELSE
                    $existing.debitAppliedAt != NONE
                END;

                LET $adjustment = IF $existing = NONE THEN (
                    CREATE ONLY paymentAdjustment SET
                        kind = "provider_adjustment",
                        target = $checkout,
                        events = [$paymentEvent],
                        status = "review",
                        reason = $reviewReason
                ) ELSE (
                    UPDATE ONLY $existing.id SET
                        events = array::union($existing.events, [$paymentEvent])
                ) END;

                LET $adjustmentId = $adjustment.id;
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
                            CREATE ONLY paymentHistory SET
                                actor = NONE,
                                target = $checkout,
                                action = "tokens.canceled",
                                details = { tokens: $pendingTokens, reason: "provider_refund" };
                        };

                        IF $creditedTokens = 0 {
                            IF !$debitAlreadyApplied {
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

                LET $benefit = (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice
                    AND type = "token_stipend"
                    LIMIT 1
                );
                LET $creditedTokens = IF $benefit.status = "applied" THEN $benefit.details.tokens ELSE 0 END;
                LET $existing = (
                    SELECT id, events, debitAppliedAt
                    FROM ONLY paymentAdjustment
                    WHERE target = $invoice
                    AND kind = "provider_adjustment"
                    LIMIT 1
                );

                LET $duplicateEvidence = IF $existing = NONE THEN false ELSE
                    array::any($existing.events, |$linkedEvent| $linkedEvent = $paymentEvent)
                END;
                LET $debitAlreadyApplied = IF $existing = NONE THEN false ELSE
                    $existing.debitAppliedAt != NONE
                END;

                LET $adjustment = IF $existing = NONE THEN (
                    CREATE ONLY paymentAdjustment SET
                        kind = "provider_adjustment",
                        target = $invoice,
                        events = [$paymentEvent],
                        status = "review",
                        reason = $reviewReason
                ) ELSE (
                    UPDATE ONLY $existing.id SET
                        events = array::union($existing.events, [$paymentEvent])
                ) END;

                LET $adjustmentId = $adjustment.id;
                IF $existing != NONE AND $duplicateEvidence = false {
                    UPDATE $adjustment.id SET updatedAt = time::now();
                };

                IF $existing = NONE OR !$duplicateEvidence {
                    IF $fullRefund {
                        IF $creditedTokens = 0 {
                            IF !$debitAlreadyApplied {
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
            .addParameter("eventId", event.id)
            .addRecord("invoice", invoiceId)
            .addParameter("currency", resource.currency)
            .addParameter("fullRefund", fullRefund)
            .addParameter("reviewReason", reviewReason)
            .queryValue<{ id: string, creditedTokens: number }>()
    }

}
