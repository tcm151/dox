import { createError, isError } from "h3"
import type { Checkout, CreateProductCheckoutRequest, CreateSubscriptionCheckoutRequest, PaymentConfirmation, PaymentEvent, PaymentProviderConfig } from "@@/shared/types/payments"

export class PaymentManager {
    private readonly provider: string

    constructor(config: PaymentProviderConfig) {
        this.provider = config.payments.provider
    }

    async createProductCheckout(request: CreateProductCheckoutRequest): Promise<Checkout> {
        return await new DatabaseQuery()
            .addSql(`
                RETURN CREATE checkout SET
                    user = $user,
                    provider = $provider,
                    mode = "payment",
                    items = $items,
                    status = "creating",
                    currency = $currency;
            `)
            .addTransaction()
            .addRecord("user", request.userId)
            .addParameter("provider", { id: this.provider })
            .addArray("items", request.items, ["product"])
            .addParameter("currency", request.currency)
            .queryOne<Checkout>()
    }

    async createSubscriptionCheckout(request: CreateSubscriptionCheckoutRequest): Promise<Checkout> {
        if (!request.item.product) {
            throw createError({
                statusCode: 500,
                statusMessage: "A subscription Checkout must contain a membership offer.",
            })
        }

        await this.canPurchaseMembership(request.userId, request.item.product)
        try {
            return await new DatabaseQuery()
                .addSql(`
                    RETURN CREATE checkout SET
                        user = $user,
                        provider = $provider,
                        mode = "subscription",
                        items = $items,
                        status = "creating",
                        currency = $currency,
                        reservation = $product;
                `)
                .addTransaction()
                .addRecord("user", request.userId)
                .addParameter("provider", { id: this.provider })
                .addRecord("product", request.item.product)
                .addArray("items", [request.item], ["product"])
                .addParameter("currency", request.currency)
                .queryOne<Checkout>()
        }
        catch (error) {
            if (isError(error) && error.statusCode === 409) {
                throw createError({
                    statusCode: 409,
                    statusMessage: "A membership Checkout or membership already exists for this offer.",
                })
            }
            throw error
        }
    }

    private async canPurchaseMembership(userId: string, productId: string): Promise<void> {
        const existing = await new DatabaseQuery()
            .addSql(`
                SELECT id
                FROM checkout
                WHERE user = $user
                AND provider.id = $provider
                AND reservation = $product
                LIMIT 1;
            `)
            .addRecord("user", userId)
            .addParameter("provider", this.provider)
            .addRecord("product", productId)
            .queryOptional<{ id: string }>()

        if (existing) {
            throw createError({
                statusCode: 409,
                statusMessage: "A membership Checkout or membership already exists for this offer.",
            })
        }
    }

    async failCheckout(checkoutId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF record::exists($checkout) {
                    LET $previousStatus = $checkout.status;
                    IF $previousStatus != "failed" {
                        UPDATE $checkout SET
                            status = "failed",
                            updatedAt = time::now(),
                            reservation = NONE;

                        CREATE purchaseHistory SET
                            actor = $checkout.user,
                            target = $checkout,
                            action = "checkout.failed",
                            details = { from: $previousStatus, to: "failed" };
                    };
                };
            `)
            .addTransaction()
            .addRecord("checkout", checkoutId)
            .execute()
    }

    async openCheckout(checkoutId: string, providerSessionId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF record::exists($checkout) {
                    LET $previousStatus = $checkout.status;
                    UPDATE $checkout SET
                        provider.sessionId = $providerSessionId,
                        status = "open",
                        updatedAt = time::now();

                    IF $previousStatus != "open" {
                        CREATE purchaseHistory SET
                            actor = $checkout.user,
                            target = $checkout,
                            action = "checkout.opened",
                            details = {
                                from: $previousStatus,
                                to: "open"
                            };
                    };
                };
            `)
            .addTransaction()
            .addRecord("checkout", checkoutId)
            .addParameter("providerSessionId", providerSessionId)
            .execute()
    }

    async markCheckoutExpired(checkoutId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF record::exists($checkout) {
                    LET $previousStatus = $checkout.status;
                    IF $previousStatus != "complete" AND $previousStatus != "expired" {
                        UPDATE $checkout SET
                            status = "expired",
                            updatedAt = time::now(),
                            reservation = NONE;

                        CREATE purchaseHistory SET
                            actor = $checkout.user,
                            target = $checkout,
                            action = "checkout.expired",
                            details = {
                                from: $previousStatus,
                                to: "expired"
                            };
                    };
                };
            `)
            .addTransaction()
            .addRecord("checkout", checkoutId)
            .execute()
    }

    async getCheckoutsForUser(userId: string): Promise<Checkout[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE user = $user
                AND provider.id = $provider
                ORDER BY createdAt DESC
            `)
            .addRecord("user", userId)
            .addParameter("provider", this.provider)
            .queryAll<Checkout>()
    }

    async getCheckoutForUser(userId: string, checkoutId: string): Promise<Checkout> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE user = $user
                AND provider.id = $provider
                AND id = $checkoutId
            `)
            .addRecord("user", userId)
            .addParameter("provider", this.provider)
            .addRecord("checkoutId", checkoutId)
            .queryOne<Checkout>()
    }

    async findCheckoutByProviderSessionId(providerSessionId?: string): Promise<Checkout | undefined> {
        if (!providerSessionId) {
            return undefined
        }

        try {
            return await new DatabaseQuery()
                .addSql(`
                    SELECT id, user, provider, mode, items, status, total, currency,
                        expiresAt, completedAt, createdAt, updatedAt
                    FROM checkout
                    WHERE provider.id = $provider
                    AND provider.sessionId = $providerSessionId
                `)
                .addParameter("provider", this.provider)
                .addParameter("providerSessionId", providerSessionId)
                .queryOne<Checkout>()
        }
        catch (error) {
            if (isError(error) && error.statusCode === 404) {
                return undefined
            }
            throw error
        }
    }

    async recordPaymentEvent(confirmation: PaymentConfirmation, checkoutId?: string): Promise<boolean> {
        const storedEvent: { id: string, type: string, time?: Date } = {
            id: confirmation.event.id,
            type: confirmation.event.type,
        }
        if (confirmation.event.time !== undefined) {
            storedEvent.time = new Date(confirmation.event.time)
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        provider = $provider,
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;
                `)
                .addParameter("provider", this.provider)
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .execute()
            return false
        }
        catch (error) {
            if (await this.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }

    async completeCheckout(confirmation: PaymentConfirmation, checkout: Pick<Checkout, "id" | "mode">): Promise<boolean> {
        return checkout.mode === "subscription"
            ? this.completeSubscriptionCheckout(confirmation, checkout.id)
            : this.completePaymentCheckout(confirmation, checkout.id)
    }

    private async completePaymentCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
        const storedEvent: { id: string, type: string, time?: Date } = {
            id: confirmation.event.id,
            type: confirmation.event.type,
        }
        if (confirmation.event.time !== undefined) {
            storedEvent.time = new Date(confirmation.event.time)
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        provider = $provider,
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;

                    IF record::exists($checkout) {
                        LET $previousStatus = $checkout.status;
                        IF $previousStatus != "complete" AND $previousStatus != "expired" {
                            UPDATE $checkout SET
                                status = "complete",
                                completedAt = time::now(),
                                updatedAt = time::now();

                            CREATE purchaseHistory SET
                                actor = $checkout.user,
                                target = $checkout,
                                action = "checkout.completed",
                                details = {
                                    from: $previousStatus,
                                    to: "complete"
                                };
                        };
                    };
                `)
                .addTransaction()
                .addParameter("provider", this.provider)
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .execute()
            return false
        }
        catch (error) {
            if (await this.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }

    private async completeSubscriptionCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
        if (confirmation.resource?.type !== "checkout_session"
            || confirmation.resource.mode !== "subscription"
            || !confirmation.resource.subscriptionId) {
            throw createError({
                statusCode: 502,
                statusMessage: "The payment provider did not return a subscription ID for the completed subscription Checkout.",
            })
        }

        const storedEvent: { id: string, type: string, time?: Date } = {
            id: confirmation.event.id,
            type: confirmation.event.type,
        }
        if (confirmation.event.time !== undefined) {
            storedEvent.time = new Date(confirmation.event.time)
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        provider = $provider,
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;

                    IF record::exists($checkout) {
                        LET $previousStatus = $checkout.status;
                        IF $previousStatus != "complete" AND $previousStatus != "expired" {
                            UPDATE $checkout SET
                                provider.subscriptionId = $subscriptionId,
                                status = "complete",
                                completedAt = time::now(),
                                updatedAt = time::now();

                            CREATE purchaseHistory SET
                                actor = $checkout.user,
                                target = $checkout,
                                action = "checkout.completed",
                                details = {
                                    from: $previousStatus,
                                    to: "complete"
                                };
                        };
                    };
                `)
                .addTransaction()
                .addParameter("provider", this.provider)
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .addParameter("subscriptionId", confirmation.resource.subscriptionId)
                .execute()
            return false
        }
        catch (error) {
            if (await this.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }

    async expireCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
        const storedEvent: { id: string, type: string, time?: Date } = {
            id: confirmation.event.id,
            type: confirmation.event.type,
        }
        if (confirmation.event.time !== undefined) {
            storedEvent.time = new Date(confirmation.event.time)
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        provider = $provider,
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;

                    IF record::exists($checkout) {
                        LET $previousStatus = $checkout.status;
                        IF $previousStatus != "complete" AND $previousStatus != "expired" {
                            UPDATE $checkout SET
                                status = "expired",
                                updatedAt = time::now(),
                                reservation = NONE;

                            CREATE purchaseHistory SET
                                actor = $checkout.user,
                                target = $checkout,
                                action = "checkout.expired",
                                details = {
                                    from: $previousStatus,
                                    to: "expired"
                                };
                        };
                    };
                `)
                .addTransaction()
                .addParameter("provider", this.provider)
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .execute()
            return false
        }
        catch (error) {
            if (await this.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }

    private async isDuplicateEvent(error: unknown, eventId: string): Promise<boolean> {
        if (!isError(error) || error.statusCode !== 409) {
            return false
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    SELECT id
                    FROM paymentEvent
                    WHERE provider = $provider
                    AND event.id = $eventId
                `)
                .addParameter("provider", this.provider)
                .addParameter("eventId", eventId)
                .queryOne<Pick<PaymentEvent, "id">>()
            return true
        }
        catch (lookupError) {
            if (isError(lookupError) && lookupError.statusCode === 404) {
                return false
            }
            throw lookupError
        }
    }
}
