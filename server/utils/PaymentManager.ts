import { isError } from "h3"
import type { Checkout, CreateCheckoutRequest, PaymentConfirmation, PaymentEvent } from "@@/shared/types/payments"

export class PaymentManager {
    constructor(private readonly providerId: string) {}

    async createCheckout(request: CreateCheckoutRequest): Promise<Checkout> {
        return new DatabaseQuery()
            .addSql(`
                RETURN CREATE checkout SET
                    user = $user,
                    provider = $provider,
                    mode = $mode,
                    items = $items,
                    status = "creating",
                    currency = $currency;
            `)
            .addTransaction()
            .addRecord("user", request.userId)
            .addParameter("provider", this.providerId)
            .addParameter("mode", request.mode)
            .addParameter("items", request.items)
            .addParameter("currency", request.currency)
            .queryOne<Checkout>()
    }

    async failCheckout(checkoutId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE $checkout SET
                    status = "failed",
                    updatedAt = time::now();
            `)
            .addRecord("checkout", checkoutId)
            .execute()
    }

    async openCheckout(checkoutId: string, providerCheckoutId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE $checkout SET
                    providerCheckoutId = $providerCheckoutId,
                    status = "open",
                    updatedAt = time::now();
            `)
            .addRecord("checkout", checkoutId)
            .addParameter("providerCheckoutId", providerCheckoutId)
            .execute()
    }

    async markCheckoutExpired(checkoutId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE $checkout SET
                    status = "expired",
                    updatedAt = time::now()
                WHERE status != "complete" AND status != "expired";
            `)
            .addRecord("checkout", checkoutId)
            .execute()
    }

    async getCheckoutsForUser(userId: string): Promise<Checkout[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, providerCheckoutId, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE user = $user
                AND provider = $provider
                ORDER BY createdAt DESC
            `)
            .addRecord("user", userId)
            .addParameter("provider", this.providerId)
            .queryAll<Checkout>()
    }

    async getCheckoutForUser(userId: string, checkoutId: string): Promise<Checkout> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, providerCheckoutId, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE user = $user
                AND provider = $provider
                AND id = $checkoutId
            `)
            .addRecord("user", userId)
            .addParameter("provider", this.providerId)
            .addRecord("checkoutId", checkoutId)
            .queryOne<Checkout>()
    }

    async findCheckoutByProviderCheckoutId(providerCheckoutId?: string): Promise<Checkout | undefined> {
        if (!providerCheckoutId) {
            return undefined
        }

        try {
            return await new DatabaseQuery()
                .addSql(`
                    SELECT id, user, provider, providerCheckoutId, mode, items, status, total, currency,
                        expiresAt, completedAt, createdAt, updatedAt
                    FROM checkout
                    WHERE provider = $provider
                    AND providerCheckoutId = $providerCheckoutId
                `)
                .addParameter("provider", this.providerId)
                .addParameter("providerCheckoutId", providerCheckoutId)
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
                .addParameter("provider", this.providerId)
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

    async completeCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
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
                .addParameter("provider", this.providerId)
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .addSql(`
                    UPDATE $checkout SET
                        status = "complete",
                        completedAt = time::now(),
                        updatedAt = time::now()
                    WHERE status != "complete" AND status != "expired";
                `)
                .addTransaction()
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
                `)
                .addParameter("provider", this.providerId)
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .addSql(`
                    UPDATE $checkout SET
                        status = "expired",
                        updatedAt = time::now()
                    WHERE status != "complete" AND status != "expired";
                `)
                .addTransaction()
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
                .addParameter("provider", this.providerId)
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
