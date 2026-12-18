import { createError } from "h3"
import type { SubscriptionTier } from "@@/shared/types"
import type { Checkout, CheckoutItem, Membership, PaymentResource, Product, Subscription, SubscriptionInterval, TokenStipendBenefit } from "@@/shared/types/payments"
import type { CreateSubscriptionCheckoutRequest, MembershipHistoryAdjustment, MembershipHistoryInvoice, MembershipHistoryItem, SubscriptionTierDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "../repos/RequestValidator"
import { tokenBalanceLimit } from "../../../shared/utils/tokens"
import { ProductManager } from "./ProductManager"

type SubscriptionCheckout = Pick<Checkout, "id" | "user" | "provider" | "mode" | "items">
type PreparedMembershipCheckout = Pick<CreateSubscriptionCheckoutRequest, "userId" | "item">

interface InvoiceEvent {
    id: string
    status: "pending" | "paid" | "failed" | "void"
    amount: number
    currency: string
    periodStart: Date
    periodEnd: Date
    paidAt?: Date
}

interface SubscriptionStipend {
    interval: SubscriptionInterval
    tokens: number
}

interface SubscriptionBenefitResult {
    status: "applied" | "skipped" | "none"
    userId: string
    tokens: number
    created: boolean
    reason?: TokenStipendBenefit["details"]["reason"]
}

interface ActiveMembershipRecord {
    tierName?: string
    tierLevel?: number
    expiresAt: string
    invoices: Array<{
        status: "pending" | "paid" | "failed" | "void"
        periodEnd?: string
        adjustments?: Array<{
            kind: string
            status: string
            events?: Array<{ resource?: PaymentResource }>
        }>
    }>
}

type MembershipSubscriptionRecord = Pick<MembershipHistoryItem, "id" | "status" | "expiresAt" | "cancelAtExpiry" | "canceledAt"> & {
    latestInvoiceId?: string | null
    checkout: {
        currency: Checkout["currency"]
        items: Array<Pick<CheckoutItem, "type" | "name" | "price" | "subscription">>
    }
    adjustments: MembershipHistoryAdjustment[]
    invoices: Array<MembershipHistoryInvoice & Pick<SubscriptionInvoice, "periodStart">>
}

export class SubscriptionManager {
    async getTiers(): Promise<SubscriptionTier[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, level, createdAt
                FROM subscriptionTier
                ORDER BY level ASC
            `)
            .queryAll<SubscriptionTier>()
    }

    async createTier(input: SubscriptionTierDraftInput): Promise<SubscriptionTier> {
        new RequestValidator("SubscriptionTier")
            .object(input, "body", (v, tier) => {
                v.match(tier.name, rules.tier.name, "name")
                v.notEmpty(tier.name, "name")
                v.match(tier.level, rules.tier.level, "level")
            })
            .confirm()

        return await new DatabaseQuery()
            .addSql(`
                LET $existingName = SELECT VALUE id
                    FROM ONLY subscriptionTier
                    WHERE name = $name
                    LIMIT 1;
                IF $existingName != NONE {
                    fn::http(409, "A subscription tier with this name already exists.");
                };
                LET $existingLevel = SELECT VALUE id
                    FROM ONLY subscriptionTier
                    WHERE level = $level
                    LIMIT 1;
                IF $existingLevel != NONE {
                    fn::http(409, "A subscription tier with this level already exists.");
                };

                LET $tier = CREATE ONLY subscriptionTier SET
                    name = $name,
                    level = $level;

                RETURN $tier.{id, name, level, createdAt};
            `)
            .addTransaction()
            .addParameter("name", input.name)
            .addParameter("level", input.level)
            .queryValue<SubscriptionTier>()
    }

    async getMembershipOffers(): Promise<Membership[]> {
        return (await ProductManager.getActiveProductsByType("membership"))
            .map(product => SubscriptionManager.asMembershipOffer(product))
    }

    async prepareMembershipCheckout(userId: string, productId: string): Promise<PreparedMembershipCheckout> {
        const [product] = await ProductManager.getProductsByIds([productId])
        if (!product || product.status !== "active" || product.type !== "membership"
            || product.billing.mode !== "subscription") {
            throw httpError(400, "This membership offer is not available.")
        }

        const offer = SubscriptionManager.asMembershipOffer(product)
        const interval = offer.billing.interval
        if (!interval) {
            throw httpError(500, "The active membership offer has no billing interval.")
        }

        return {
            userId,
            item: {
                name: offer.name,
                price: offer.price,
                quantity: 1,
                product: offer.id,
                type: offer.type,
                fulfillment: offer.fulfillment,
                status: "pending",
                subscription: { interval },
            },
        }
    }

    async prepareMembershipRetryCheckout(userId: string, checkout: Checkout): Promise<PreparedMembershipCheckout> {
        if (checkout.mode !== "subscription") {
            throw httpError(404, "Membership purchase not found.")
        }
        if (checkout.status !== "expired" && checkout.status !== "failed") {
            throw createError({
                statusCode: 409,
                statusMessage: "Only expired or failed checkouts can be retried.",
            })
        }

        const [item] = checkout.items
        const product = item?.product
        if (checkout.items.length !== 1 || !item || typeof product !== "string") {
            throw createError({
                statusCode: 500,
                statusMessage: "The stored subscription Checkout has an invalid membership offer.",
            })
        }

        return { userId, item: { ...item, product } }
    }

    private static asMembershipOffer(product: Product): Membership {
        const interval = product.billing.interval
        const tier = product.fulfillment.tier
        if (product.type !== "membership" || product.status !== "active" || product.billing.mode !== "subscription"
            || !SubscriptionManager.isInterval(interval)
            || typeof tier !== "string" || !tier.startsWith("subscriptionTier:")) {
            throw createError({
                statusCode: 500,
                statusMessage: "The active membership offer has an invalid billing or fulfillment definition.",
            })
        }
        return product as Membership
    }

    private static isInterval(value: unknown): value is SubscriptionInterval {
        return value === "week" || value === "month" || value === "year"
    }

    async cleanupExpired(now = new Date()): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                LET $overdue = (
                    UPDATE subscription SET
                        status = "overdue",
                        updatedAt = time::now()
                    WHERE status = "active"
                    AND cancelAtExpiry = false
                    AND expiresAt <= $now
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
            .addParameter("now", now)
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

    async recordInvoiceReceipt(subscriptionId: string, invoice: InvoiceEvent): Promise<{ id: string, status: InvoiceEvent["status"] }> {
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

                    RETURN { id: $createdInvoice.id, status: $status };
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

                    RETURN { id: $existingInvoice.id, status: $status };
                };

                RETURN { id: $existingInvoice.id, status: $existingInvoice.status };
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
            .queryValue<{ id: string, status: InvoiceEvent["status"] }>()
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
                
                LET $tokenUseEnabled = (
                    SELECT VALUE tokens.enabled
                    FROM ONLY appSettings:default
                    LIMIT 1
                );
                IF $tokenUseEnabled = NONE {
                    fn::http(500, "Application token settings are unavailable.");
                };

                LET $existingBenefit = (
                    SELECT status, details
                    FROM ONLY subscriptionBenefit
                    WHERE invoice = $invoice.id
                    AND type = "token_stipend"
                    LIMIT 1
                );

                IF $existingBenefit != NONE AND $existingBenefit.status NOT IN ["applied", "skipped"] {
                    fn::http(409, "The existing membership stipend requires review.");
                };

                LET $notApplied = ($existingBenefit.status = "applied" AND $existingBenefit.details.reason != NONE);
                LET $mustSkip = ($existingBenefit.status = "skipped" AND $existingBenefit.details.reason NOT IN ["wallet_capacity", "token_use_disabled"]);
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

                IF $tokenUseEnabled AND $subscription.checkout.user.tokens + $tokens <= $tokenBalanceLimit {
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
                    LET $reason = IF $tokenUseEnabled THEN "wallet_capacity" ELSE "token_use_disabled" END;
                    LET $benefit = (
                        CREATE ONLY subscriptionBenefit SET
                        invoice = $invoice.id,
                        type = "token_stipend",
                        status = "skipped",
                        details = {
                            tokens: $tokens,
                            interval: $interval,
                            reason: $reason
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
                            reason: $reason
                        };

                    RETURN {
                        status: $benefit.status ?? "none",
                        userId: $subscription.checkout.user,
                        tokens: $tokens,
                        created: true,
                        reason: $reason,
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

    async updateSubscriptionPeriod(subscriptionId: string, invoiceId: string, now = new Date()): Promise<void> {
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
                    LET $nextStatus = IF $invoice.periodEnd <= $now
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
            .addParameter("now", now)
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
                SELECT id, status, expiresAt, cancelAtExpiry, canceledAt,
                    (SELECT VALUE id FROM ONLY $parent.invoices ORDER BY periodStart DESC, createdAt DESC, id DESC LIMIT 1) AS latestInvoiceId,
                    checkout.{currency, items.{type, name, price, subscription.{interval}}},
                    adjustments.{kind, status},
                    invoices.{id, status, amount, currency, periodEnd, paidAt, adjustments.{kind, status}}
                FROM subscription
                WHERE checkout.user = $user
                ORDER BY createdAt DESC;
            `)
            .addRecord("user", userId)
            .queryAll<MembershipSubscriptionRecord>()

        return subscriptions.map(SubscriptionManager.toMembershipHistoryItem)
    }

    async getCurrentMembershipForUser(userId: string): Promise<MembershipHistoryItem | undefined> {
        const membership = await new DatabaseQuery()
            .addSql(`
                SELECT id, status, expiresAt, cancelAtExpiry, canceledAt,
                    (SELECT VALUE id FROM ONLY $parent.invoices ORDER BY periodStart DESC, createdAt DESC, id DESC LIMIT 1) AS latestInvoiceId,
                    checkout.{currency, items.{type, name, price, subscription.{interval}}},
                    adjustments.{kind, status},
                    invoices.{id, status, amount, currency, periodEnd, paidAt, adjustments.{kind, status}}
                FROM subscription
                WHERE checkout.user = $user
                AND status IN ["pending", "active", "overdue"]
                ORDER BY createdAt DESC
                LIMIT 1;
            `)
            .addRecord("user", userId)
            .queryOptional<MembershipSubscriptionRecord>()

        return membership ? SubscriptionManager.toMembershipHistoryItem(membership) : undefined
    }

    private static toMembershipHistoryItem({ checkout, ...subscription }: MembershipSubscriptionRecord): MembershipHistoryItem {
        const item = checkout.items[0];
        if (!item || item.type !== "membership") {
            throw new Error("A stored membership Checkout has no valid offer snapshot.")
        }

        return {
            ...subscription,
            latestInvoiceId: subscription.latestInvoiceId ?? null,
            currency: checkout.currency,
            offer: {
                name: item.name,
                price: item.price,
                interval: item.subscription?.interval,
            },
        }
    }

    async hasActiveMembership(userId: string, now = new Date()): Promise<boolean> {
        const subscriptionId = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM subscription
                WHERE checkout.user = $user
                AND status = "active"
                AND expiresAt > $now
                LIMIT 1;
            `)
            .addRecord("user", userId)
            .addParameter("now", now)
            .queryOptional<string>()

        return subscriptionId !== undefined
    }

    async getActiveMembershipTier(userId: string, now = new Date()): Promise<{ name: string, level: number } | undefined> {
        const membership = await new DatabaseQuery()
            .addSql(`
                SELECT checkout.items[0].fulfillment.tier.name AS tierName,
                    checkout.items[0].fulfillment.tier.level AS tierLevel,
                    expiresAt,
                    invoices.{status, periodEnd, adjustments.{kind, status, events.{resource}}}
                FROM subscription
                WHERE checkout.user = $user
                AND status = "active"
                AND expiresAt > $now
                LIMIT 1
            `)
            .addRecord("user", userId)
            .addParameter("now", now)
            .queryOptional<ActiveMembershipRecord>()

        if (!membership || !membership.tierName || typeof membership.tierLevel !== "number" || !Number.isInteger(membership.tierLevel)) return undefined
        if (SubscriptionManager.isCurrentInvoiceRefunded(membership)) return undefined
        return { name: membership.tierName, level: membership.tierLevel }
    }

    private static isCurrentInvoiceRefunded(membership: ActiveMembershipRecord): boolean {
        const expiresAt = Date.parse(membership.expiresAt)
        const currentInvoice = membership.invoices.find(invoice =>
            invoice.status === "paid"
            && invoice.periodEnd !== undefined
            && Date.parse(invoice.periodEnd) === expiresAt,
        )
        if (!currentInvoice) return false

        return currentInvoice.adjustments?.some(adjustment =>
            (adjustment.kind === "voluntary_refund" && adjustment.status === "completed")
            || adjustment.events?.some(({ resource }) =>
                resource?.type === "payment_adjustment"
                && resource.kind === "refund"
                && resource.status === "succeeded"
                && resource.fullRefund === true,
            ),
        ) === true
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
