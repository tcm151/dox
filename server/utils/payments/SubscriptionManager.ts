import type { MembershipHistoryItem } from "@@/shared/types/memberships"
import type { Checkout, PaymentAdjustmentStatus, Subscription, SubscriptionBenefit, SubscriptionInterval, SubscriptionInvoice } from "@@/shared/types/payments"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"

export type SubscriptionCheckout = Pick<Checkout, "id" | "user" | "provider" | "mode" | "items">

export interface InvoiceEvent {
    id: string
    status: "pending" | "paid" | "failed" | "void"
    amount: number
    currency: string
    periodStart: Date
    periodEnd: Date
    paidAt?: Date
}

export interface SubscriptionStipend {
    interval: SubscriptionInterval
    tokens: number
}

export interface SubscriptionBenefitResult {
    status: "applied" | "skipped" | "none"
    userId: string
    tokens: number
    created: boolean
}

type MembershipSubscriptionRecord = Pick<Subscription, "id" | "status" | "startsAt" | "expiresAt" | "cancelAtExpiry" | "canceledAt" | "createdAt"> & {
    checkout: Pick<Checkout, "items" | "currency">
    invoices: Array<Pick<SubscriptionInvoice, "id" | "status" | "amount" | "currency" | "periodStart" | "periodEnd" | "paidAt" | "createdAt"> & {
        benefit?: Pick<SubscriptionBenefit, "status" | "details"> | null
        refundStatus?: PaymentAdjustmentStatus | null
    }>
    cancellationStatus?: PaymentAdjustmentStatus | null
}

export class SubscriptionManager {
    async cleanupExpired(): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                LET $overdue = (
                    UPDATE subscription SET
                        status = "overdue",
                        updatedAt = time::now()
                    WHERE status = "active"
                    AND cancelAtExpiry = false
                    AND expiresAt <= time::now()
                );

                FOR $subscription IN $overdue {
                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $subscription.id,
                        action = "membership.status.changed",
                        details = {
                            from: "active",
                            to: "overdue"
                        };
                };
            `)
            .addTransaction()
            .execute()
    }

    async getInvoiceId(providerInvoiceId: string): Promise<string | undefined> {
        const invoiceId = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM ONLY subscriptionInvoice
                WHERE provider.invoiceId = $invoiceId
                LIMIT 1;
            `)
            .addParameter("invoiceId", providerInvoiceId)
            .queryValue<string | null>()

        return invoiceId ?? undefined
    }

    async recordInvoiceReceipt(subscriptionId: string, invoice: InvoiceEvent): Promise<InvoiceEvent["status"]> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($subscription) {
                    fn::http(404, "Subscription not found.");
                };
                LET $existingInvoice = (
                    SELECT id, status
                    FROM ONLY subscriptionInvoice
                    WHERE subscription = $subscription
                    AND provider.invoiceId = $invoiceId
                    LIMIT 1
                );

                IF $existingInvoice = NONE {
                    LET $createdInvoice = (
                        CREATE ONLY subscriptionInvoice SET
                            subscription = $subscription,
                            provider = { invoiceId: $invoiceId },
                            status = $status,
                            amount = $amount,
                            currency = $currency,
                            periodStart = $periodStart,
                            periodEnd = $periodEnd,
                            paidAt = $paidAt
                    );

                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $createdInvoice.id,
                        action = $action,
                        details = {
                            from: "none",
                            to: $status
                        };

                    RETURN $status;
                };

                LET $failed = ($existingInvoice.status = "failed" AND $status IN ["paid", "void"]);
                LET $pending = ($existingInvoice.status = "pending" AND $status IN ["paid", "failed", "void"]);

                IF $failed OR $pending {
                    UPDATE $existingInvoice.id SET
                        status = $status,
                        amount = $amount,
                        currency = $currency,
                        periodStart = $periodStart,
                        periodEnd = $periodEnd,
                        paidAt = $paidAt,
                        updatedAt = time::now();

                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $existingInvoice.id,
                        action = $action,
                        details = {
                            from: $existingInvoice.status,
                            to: $status
                        };

                    RETURN $status;
                };

                RETURN $existingInvoice.status;
            `)
            .addTransaction()
            .addRecord("subscription", subscriptionId)
            .addParameter("invoiceId", invoice.id)
            .addParameter("status", invoice.status)
            .addParameter("amount", invoice.amount)
            .addParameter("currency", invoice.currency)
            .addParameter("periodStart", invoice.periodStart)
            .addParameter("periodEnd", invoice.periodEnd)
            .addParameter("paidAt", invoice.paidAt)
            .addParameter("action", `membership.invoice.${invoice.status}`)
            .queryValue<InvoiceEvent["status"]>()
    }

    async awardSubscriptionBenefits(subscriptionId: string, invoiceId: string, stipend: SubscriptionStipend): Promise<SubscriptionBenefitResult> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($subscription) {
                    fn::http(404, "Subscription not found.");
                };
                IF !record::exists($subscription.checkout) {
                    fn::http(404, "Subscription Checkout not found.");
                };
                IF !record::exists($subscription.checkout.user) {
                    fn::http(404, "Subscription owner not found.");
                };
                
                LET $invoice = (
                    SELECT id, status
                    FROM ONLY subscriptionInvoice
                    WHERE subscription = $subscription
                    AND provider.invoiceId = $invoiceId
                    LIMIT 1
                );
                IF $invoice = NONE {
                    fn::http(404, "Subscription invoice not found.");
                };
                
                LET $existingBenefit = (
                    SELECT id, status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice.id
                    AND type = "token_stipend"
                    LIMIT 1
                );

                IF $existingBenefit != NONE AND $existingBenefit.status NOT IN ["applied", "skipped"] {
                    fn::http(409, "The existing membership stipend requires review.");
                };

                LET $notApplied = ($existingBenefit.status = "applied" AND $existingBenefit.details.reason != NONE);
                LET $mustSkip = ($existingBenefit.status = "skipped" AND $existingBenefit.details.reason != "wallet_capacity");
                LET $mismatch = ($existingBenefit.details.tokens != $tokens OR $existingBenefit.details.interval != $interval);

                IF $existingBenefit != NONE AND ($mismatch OR $notApplied OR $mustSkip) {
                    fn::http(409, "The existing membership stipend has invalid details and requires review.");
                };

                IF !($invoice.status = "paid" AND $existingBenefit = NONE) {
                    RETURN {
                        status: $existingBenefit.status ?? "none",
                        userId: $subscription.checkout.user,
                        tokens: $tokens,
                        created: false,
                    };
                };

                IF $subscription.checkout.user.tokens + $tokens <= $tokenBalanceLimit {
                    LET $benefit = (
                        CREATE ONLY subscriptionBenefit SET
                            invoice = $invoice.id,
                            type = "token_stipend",
                            status = "applied",
                            details = {
                                tokens: $tokens,
                                interval: $interval
                            }
                    );

                    UPDATE $subscription.checkout.user SET
                        tokens += $tokens;

                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $benefit.id,
                        action = "membership.stipend.applied",
                        details = {
                            invoice: $invoice.id,
                            tokens: $tokens,
                            interval: $interval
                        };

                    RETURN {
                        status: $benefit.status ?? "none",
                        userId: $subscription.checkout.user,
                        tokens: $tokens,
                        created: true,
                    };
                }
                ELSE {
                    LET $benefit = (
                        CREATE ONLY subscriptionBenefit SET
                        invoice = $invoice.id,
                        type = "token_stipend",
                        status = "skipped",
                        details = {
                            tokens: $tokens,
                            interval: $interval,
                            reason: "wallet_capacity"
                        }
                    );
                    
                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $benefit.id,
                        action = "membership.stipend.skipped",
                        details = {
                            invoice: $invoice.id,
                            tokens: $tokens,
                            interval: $interval,
                            reason: "wallet_capacity"
                        };

                    RETURN {
                        status: $benefit.status ?? "none",
                        userId: $subscription.checkout.user,
                        tokens: $tokens,
                        created: true,
                    };
                };
            `)
            .addTransaction()
            .addRecord("subscription", subscriptionId)
            .addParameter("invoiceId", invoiceId)
            .addParameter("tokens", stipend.tokens)
            .addParameter("interval", stipend.interval)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryValue<SubscriptionBenefitResult>()
    }

    async updateSubscriptionPeriod(subscriptionId: string, invoiceId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($subscription) {
                    fn::http(404, "Subscription not found.");
                };
                LET $invoice = (
                    SELECT periodStart, periodEnd, status
                    FROM ONLY subscriptionInvoice
                    WHERE subscription = $subscription
                    AND provider.invoiceId = $invoiceId
                    LIMIT 1
                );
                IF $invoice = NONE {
                    fn::http(404, "Subscription invoice not found.");
                };
                IF $invoice.status = "paid" AND $subscription.status != "canceled"
                AND ($subscription.expiresAt = NONE OR $invoice.periodEnd > $subscription.expiresAt) {
                    LET $previousStatus = $subscription.status;
                    LET $previousStartsAt = $subscription.startsAt;
                    LET $previousExpiresAt = $subscription.expiresAt;
                    LET $nextStatus = IF $invoice.periodEnd <= time::now()
                        AND $subscription.cancelAtExpiry = false
                        THEN "overdue"
                        ELSE "active"
                    END;

                    UPDATE $subscription SET
                        status = $nextStatus,
                        startsAt = $invoice.periodStart,
                        expiresAt = $invoice.periodEnd,
                        updatedAt = time::now();

                    CREATE paymentHistory SET
                        actor = $subscription.checkout.user,
                        target = $subscription.id,
                        action = "membership.period.updated",
                        details = {
                            from: {
                                startsAt: $previousStartsAt,
                                expiresAt: $previousExpiresAt
                            },
                            to: {
                                startsAt: $invoice.periodStart,
                                expiresAt: $invoice.periodEnd
                            }
                        };

                    IF $previousStatus != $nextStatus {
                        CREATE paymentHistory SET
                            actor = $subscription.checkout.user,
                            target = $subscription.id,
                            action = "membership.status.changed",
                            details = {
                                from: $previousStatus,
                                to: $nextStatus
                            };
                    };
                };

            `)
            .addTransaction()
            .addRecord("subscription", subscriptionId)
            .addParameter("invoiceId", invoiceId)
            .execute()
    }

    async cancel(subscriptionId: string, cancelAtExpiry: boolean, canceledAt: Date): Promise<void> {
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

    async cancelLater(subscriptionId: string, cancelAtExpiry: boolean): Promise<void> {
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

    async findCheckout(checkoutId?: string, providerSubscriptionId?: string): Promise<SubscriptionCheckout | undefined> {
        if (checkoutId) {
            return this.getCheckout(checkoutId)
        }

        if (!providerSubscriptionId) return undefined

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items
                FROM checkout
                WHERE provider.subscriptionId = $providerSubscriptionId
                AND mode = "subscription"
                LIMIT 1;
            `)
            .addParameter("providerSubscriptionId", providerSubscriptionId)
            .queryOptional<SubscriptionCheckout>()
    }

    async getCheckout(checkoutId: string): Promise<SubscriptionCheckout | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items
                FROM checkout
                WHERE id = $checkoutId
                AND mode = "subscription"
                LIMIT 1;
            `)
            .addRecord("checkoutId", checkoutId)
            .queryOptional<SubscriptionCheckout>()
    }

    async storeProviderSubscriptionId(checkoutId: string, providerSubscriptionId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($checkoutId) OR $checkoutId.mode != "subscription" {
                    fn::http(404, "Subscription Checkout not found.");
                };
                IF $checkoutId.provider.subscriptionId != NONE AND $checkoutId.provider.subscriptionId != $providerSubscriptionId {
                    fn::http(409, "The provider subscription ID does not match the stored Checkout.");
                };
                IF $checkoutId.provider.subscriptionId = NONE {
                    UPDATE $checkoutId SET
                        provider.subscriptionId = $providerSubscriptionId,
                        updatedAt = time::now();
                };
            `)
            .addTransaction()
            .addRecord("checkoutId", checkoutId)
            .addParameter("providerSubscriptionId", providerSubscriptionId)
            .execute()
    }

    async getSubscriptionForCheckout(checkoutId: string): Promise<string | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM subscription
                WHERE checkout = $checkoutId
                LIMIT 1;
            `)
            .addRecord("checkoutId", checkoutId)
            .queryOptional<string>()
    }

    async getMembershipHistoryForUser(userId: string): Promise<MembershipHistoryItem[]> {
        const subscriptions = await new DatabaseQuery()
            .addSql(`
                SELECT id, status, startsAt, expiresAt, cancelAtExpiry, canceledAt, createdAt,
                    checkout.{items, currency},
                    (SELECT id, status, amount, currency, periodStart, periodEnd, paidAt, createdAt,
                        (SELECT status, details
                            FROM ONLY subscriptionBenefit
                            WHERE invoice = $parent.id
                            AND type = "token_stipend"
                            LIMIT 1) AS benefit,
                        (SELECT VALUE status
                            FROM ONLY paymentAdjustment
                            WHERE target = $parent.id
                            AND kind = "voluntary_refund"
                            LIMIT 1) AS refundStatus
                    FROM subscriptionInvoice
                    WHERE subscription = $parent.id
                    ORDER BY createdAt DESC
                    LIMIT 50) AS invoices,
                    (SELECT VALUE status
                        FROM ONLY paymentAdjustment
                        WHERE target = $parent.id
                        AND kind = "membership_cancellation"
                        LIMIT 1) AS cancellationStatus
                FROM subscription
                WHERE checkout.user = $user
                ORDER BY createdAt DESC;
            `)
            .addRecord("user", userId)
            .queryAll<MembershipSubscriptionRecord>()

        return subscriptions.map(({ checkout, ...subscription }) => {
            const item = checkout.items[0]
            if (!item || item.type !== "membership") {
                throw new Error("A stored membership Checkout has no valid offer snapshot.")
            }

            return {
                ...subscription,
                currency: checkout.currency,
                cancellationStatus: subscription.cancellationStatus ?? undefined,
                invoices: subscription.invoices.map((invoice) => {
                    const tokens = invoice.benefit?.details.tokens
                    return {
                        id: invoice.id,
                        status: invoice.status,
                        amount: invoice.amount,
                        currency: invoice.currency,
                        periodStart: invoice.periodStart,
                        periodEnd: invoice.periodEnd,
                        paidAt: invoice.paidAt,
                        createdAt: invoice.createdAt,
                        benefit: invoice.benefit
                            ? {
                                status: invoice.benefit.status,
                                tokens: typeof tokens === "number" ? tokens : undefined,
                            }
                            : undefined,
                        refundStatus: invoice.refundStatus ?? undefined,
                    }
                }),
                offer: {
                    name: item.name,
                    price: item.price,
                    quantity: item.quantity,
                    interval: item.subscription?.interval,
                    tier: typeof item.fulfillment?.tier === "string" ? item.fulfillment.tier : undefined,
                },
            }
        })
    }

    async hasActiveMembership(userId: string): Promise<boolean> {
        const subscriptionId = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM subscription
                WHERE checkout.user = $user
                AND status = "active"
                AND expiresAt > time::now()
                LIMIT 1;
            `)
            .addRecord("user", userId)
            .queryOptional<string>()

        return subscriptionId !== undefined
    }

    async createSubscriptionForCheckout(checkoutId: string): Promise<string> {
        return await new DatabaseQuery()
            .addSql(`
                LET $subscription = (
                    CREATE ONLY subscription SET
                        checkout = $checkoutId
                );

                CREATE paymentHistory SET
                    actor = $checkoutId.user,
                    target = $subscription.id,
                    action = "membership.created",
                    details = {
                        from: "none",
                        to: $subscription.status
                    };

                RETURN $subscription.id;
            `)
            .addTransaction()
            .addRecord("checkoutId", checkoutId)
            .queryValue<string>()
    }
}
