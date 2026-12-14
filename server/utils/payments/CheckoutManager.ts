import { createError, isError } from "h3"
import type { Checkout, PaymentConfirmation } from "@@/shared/types/payments"
import type { CheckoutPurchaseHistoryItem, CreateProductCheckoutRequest, CreateSubscriptionCheckoutRequest } from "@@/shared/types/requests"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { PaymentEventManager } from "./PaymentEventManager"

export class CheckoutManager {
    private readonly events = new PaymentEventManager()

    async createProductCheckout(request: CreateProductCheckoutRequest): Promise<Checkout> {
        await SettingsManager.canPurchaseTokens()
        return await this.createProductCheckoutRecord(request)
    }

    async createProductRecoveryCheckout(request: CreateProductCheckoutRequest): Promise<Checkout> {
        return await this.createProductCheckoutRecord(request)
    }

    private async createProductCheckoutRecord(request: CreateProductCheckoutRequest): Promise<Checkout> {
        return await new DatabaseQuery()
            .addSql(`
                RETURN CREATE checkout SET
                    user = $user,
                    mode = "payment",
                    items = $items,
                    status = "creating",
                    currency = $currency;
            `)
            .addRecord("user", request.userId)
            .addArray("items", request.items, ["product"])
            .addParameter("currency", request.currency)
            .addTransaction()
            .queryOne<Checkout>()
    }

    async createSubscriptionCheckout(request: CreateSubscriptionCheckoutRequest): Promise<Checkout> {
        await SettingsManager.canPurchaseMemberships()
        return await this.createSubscriptionCheckoutRecord(request)
    }

    async createSubscriptionRecoveryCheckout(request: CreateSubscriptionCheckoutRequest): Promise<Checkout> {
        return await this.createSubscriptionCheckoutRecord(request)
    }

    private async createSubscriptionCheckoutRecord(request: CreateSubscriptionCheckoutRequest): Promise<Checkout> {
        if (!request.item.product) {
            throw createError({
                statusCode: 500,
                statusMessage: "A subscription Checkout must contain a membership offer.",
            })
        }

        try {
            return await new DatabaseQuery()
                .addSql(`
                    RETURN CREATE checkout SET
                        user = $user,
                        mode = "subscription",
                        items = $items,
                        status = "creating",
                        currency = $currency,
                        reservation = "membership";
                `)
                .addTransaction()
                .addRecord("user", request.userId)
                .addRecord("product", request.item.product)
                .addArray("items", [request.item], ["product"])
                .addParameter("currency", request.currency)
                .queryOne<Checkout>()
        }
        catch (error) {
            if (isError(error) && error.statusCode === 409) {
                throw createError({
                    statusCode: 409,
                    statusMessage: "A membership Checkout or membership already exists for this user.",
                })
            }
            throw error
        }
    }

    async getPendingTokenPurchaseCheckouts(): Promise<Pick<Checkout, "id" | "mode" | "items">[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, mode, items
                FROM checkout
                WHERE mode = "payment"
                AND status = "complete"
                AND array::any(items, |$item| $item.status = "pending" AND $item.type = "tokens")
                ORDER BY createdAt ASC
            `)
            .queryAll<Pick<Checkout, "id" | "mode" | "items">>()
    }

    async failCheckout(checkoutId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF record::exists($checkout) {
                    IF $checkout.status != "failed" {
                        UPDATE $checkout SET
                            status = "failed",
                            updatedAt = time::now(),
                            reservation = NONE;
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
                    UPDATE $checkout SET
                        provider.sessionId = $providerSessionId,
                        status = "open",
                        updatedAt = time::now();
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
                    IF $checkout.status NOT IN ["complete", "expired"] {
                        UPDATE $checkout SET
                            status = "expired",
                            updatedAt = time::now(),
                            reservation = NONE;
                    };
                };
            `)
            .addTransaction()
            .addRecord("checkout", checkoutId)
            .execute()
    }

    async getUserCheckoutHistory(userId: string): Promise<CheckoutPurchaseHistoryItem[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt,
                    adjustments[WHERE $this.kind = "voluntary_refund"].first().status AS refundStatus
                FROM checkout
                WHERE user = $user
                ORDER BY createdAt DESC
            `)
            .addRecord("user", userId)
            .queryAll<CheckoutPurchaseHistoryItem>()
    }

    async getUserCheckout(userId: string, checkoutId: string): Promise<Checkout> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE user = $user
                AND id = $checkoutId
            `)
            .addRecord("user", userId)
            .addRecord("checkoutId", checkoutId)
            .queryOne<Checkout>()
    }

    async getCheckoutById(checkoutId: string): Promise<Checkout> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = $checkoutId
                LIMIT 1
            `)
            .addRecord("checkoutId", checkoutId)
            .queryOne<Checkout>()
    }

    async getCheckoutByProvider(providerSessionId?: string): Promise<Checkout | undefined> {
        if (!providerSessionId) {
            return undefined
        }

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE provider.sessionId = $providerSessionId
            `)
            .addParameter("providerSessionId", providerSessionId)
            .queryOptional<Checkout>()
    }

    async completeCheckout(confirmation: PaymentConfirmation, checkout: Pick<Checkout, "id" | "mode">): Promise<boolean> {
        return checkout.mode === "subscription"
            ? this.completeSubscriptionCheckout(confirmation, checkout.id)
            : this.completePaymentCheckout(confirmation, checkout.id)
    }

    private async completePaymentCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
        const storedEvent = this.events.createEventEnvelope(confirmation)

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;

                    IF record::exists($checkout) {
                        IF $checkout.status NOT IN ["complete", "expired"] {
                            UPDATE $checkout SET
                                status = "complete",
                                completedAt = time::now(),
                                updatedAt = time::now();
                        };
                    };
                `)
                .addTransaction()
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .execute()
            return false
        }
        catch (error) {
            if (await this.events.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }

    private async completeSubscriptionCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
        if (confirmation.resource?.type !== "checkout_session" || confirmation.resource.mode !== "subscription" || !confirmation.resource.subscriptionId) {
            throw createError({
                statusCode: 502,
                statusMessage: "The payment provider did not return a subscription ID for the completed subscription Checkout.",
            })
        }

        const storedEvent = this.events.createEventEnvelope(confirmation)

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;

                    IF record::exists($checkout) {
                        IF $checkout.status NOT IN ["complete", "expired"] {
                            UPDATE $checkout SET
                                provider.subscriptionId = $subscriptionId,
                                status = "complete",
                                completedAt = time::now(),
                                updatedAt = time::now();
                        };
                    };
                `)
                .addTransaction()
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .addParameter("subscriptionId", confirmation.resource.subscriptionId)
                .execute()
            return false
        }
        catch (error) {
            if (await this.events.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }

    async expireCheckout(confirmation: PaymentConfirmation, checkoutId: string): Promise<boolean> {
        const storedEvent = this.events.createEventEnvelope(confirmation)

        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;

                    IF record::exists($checkout) {
                        IF $checkout.status NOT IN ["complete", "expired"] {
                            UPDATE $checkout SET
                                status = "expired",
                                updatedAt = time::now(),
                                reservation = NONE;
                        };
                    };
                `)
                .addTransaction()
                .addParameter("event", storedEvent)
                .addRecord("checkout", checkoutId)
                .addParameter("related", confirmation.related)
                .addParameter("resource", confirmation.resource)
                .execute()
            return false
        }
        catch (error) {
            if (await this.events.isDuplicateEvent(error, confirmation.event.id)) {
                return true
            }
            throw error
        }
    }
}
