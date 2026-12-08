import type { Checkout, SubscriptionInterval } from "@@/shared/types/payments"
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

export class SubscriptionManager {
    constructor(private readonly providerId: string) {}

    async cleanupExpired(): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE subscription SET
                    status = "overdue",
                    updatedAt = time::now()
                WHERE status = "active"
                AND cancelAtExpiry = false
                AND expiresAt <= time::now()
                AND checkout.provider.id = $provider;
            `)
            .addParameter("provider", this.providerId)
            .execute()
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
                    CREATE subscriptionInvoice SET
                        subscription = $subscription,
                        provider = { invoiceId: $invoiceId },
                        status = $status,
                        amount = $amount,
                        currency = $currency,
                        periodStart = $periodStart,
                        periodEnd = $periodEnd,
                        paidAt = $paidAt;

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
                    SELECT id, status
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice.id
                    AND type = "token_stipend"
                    LIMIT 1
                );

                IF $existingBenefit != NONE AND $existingBenefit.status NOT IN ["applied", "skipped"] {
                    fn::http(409, "The existing membership stipend requires review.");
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

                    CREATE purchaseHistory SET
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
                    
                    CREATE purchaseHistory SET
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
                    IF $invoice.periodEnd <= time::now() AND $subscription.cancelAtExpiry = false {
                        UPDATE $subscription SET
                            status = "overdue",
                            startsAt = $invoice.periodStart,
                            expiresAt = $invoice.periodEnd,
                            updatedAt = time::now();
                    } ELSE {
                        UPDATE $subscription SET
                            status = "active",
                            startsAt = $invoice.periodStart,
                            expiresAt = $invoice.periodEnd,
                            updatedAt = time::now();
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
                UPDATE $subscription SET
                    status = "canceled",
                    cancelAtExpiry = $cancelAtExpiry,
                    canceledAt = $canceledAt,
                    updatedAt = time::now()
                WHERE status != "canceled";
            `)
            .addRecord("subscription", subscriptionId)
            .addParameter("cancelAtExpiry", cancelAtExpiry)
            .addParameter("canceledAt", canceledAt)
            .execute()
    }

    async cancelLater(subscriptionId: string, cancelAtExpiry: boolean): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE $subscription SET
                    cancelAtExpiry = $cancelAtExpiry,
                    updatedAt = time::now()
                WHERE status != "canceled"
                AND cancelAtExpiry != $cancelAtExpiry;
            `)
            .addRecord("subscription", subscriptionId)
            .addParameter("cancelAtExpiry", cancelAtExpiry)
            .execute()
    }

    async findCheckout(checkoutId?: string, providerSubscriptionId?: string): Promise<SubscriptionCheckout | undefined> {
        if (checkoutId) {
            return this.getCheckout(checkoutId)
        }

        if (!providerSubscriptionId) return undefined

        const checkout = await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items
                FROM ONLY checkout
                WHERE provider.id = $provider
                AND provider.subscriptionId = $providerSubscriptionId
                AND mode = "subscription"
                LIMIT 1;
            `)
            .addParameter("provider", this.providerId)
            .addParameter("providerSubscriptionId", providerSubscriptionId)
            .queryValue<SubscriptionCheckout | null>()

        return checkout ?? undefined
    }

    async getCheckout(checkoutId: string): Promise<SubscriptionCheckout | undefined> {
        const checkout = await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items
                FROM ONLY $checkoutId
                WHERE provider.id = $provider
                AND mode = "subscription"
                LIMIT 1;
            `)
            .addRecord("checkoutId", checkoutId)
            .addParameter("provider", this.providerId)
            .queryValue<SubscriptionCheckout | null>()
        return checkout ?? undefined
    }

    async storeProviderSubscriptionId(checkoutId: string, providerSubscriptionId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($checkoutId) OR $checkoutId.provider.id != $provider OR $checkoutId.mode != "subscription" {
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
            .addParameter("provider", this.providerId)
            .addParameter("providerSubscriptionId", providerSubscriptionId)
            .execute()
    }

    async getSubscriptionForCheckout(checkoutId: string): Promise<string | undefined> {
        const subscription = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM ONLY subscription
                WHERE checkout = $checkoutId
                LIMIT 1;
            `)
            .addRecord("checkoutId", checkoutId)
            .queryValue<string | null>()
        return subscription ?? undefined
    }

    async createSubscriptionForCheckout(checkoutId: string): Promise<string> {
        const subscription = await new DatabaseQuery()
            .addSql(`
                RETURN CREATE subscription SET
                    checkout = $checkoutId;
            `)
            .addRecord("checkoutId", checkoutId)
            .queryValue<{ id: string }>()
        return subscription.id
    }
}
