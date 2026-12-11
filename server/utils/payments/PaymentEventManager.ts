import { isError } from "h3"
import type { PaymentConfirmation, PaymentEvent } from "@@/shared/types/payments"

interface StoredPaymentEvent {
    id: string
    type: string
    time?: Date
}

export class PaymentEventManager {
    createEventEnvelope(confirmation: PaymentConfirmation): StoredPaymentEvent {
        const event: StoredPaymentEvent = {
            id: confirmation.event.id,
            type: confirmation.event.type,
        }
        if (confirmation.event.time !== undefined) {
            event.time = new Date(confirmation.event.time)
        }
        return event
    }

    async recordPaymentEvent(confirmation: PaymentConfirmation, checkoutId?: string): Promise<boolean> {
        try {
            await new DatabaseQuery()
                .addSql(`
                    CREATE paymentEvent SET
                        event = $event,
                        checkout = $checkout,
                        related = $related,
                        resource = $resource;
                `)
                .addParameter("event", this.createEventEnvelope(confirmation))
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

    async linkEventRecords(eventId: string, links: { subscriptionId?: string, invoiceId?: string }): Promise<void> {
        if (!links.subscriptionId && !links.invoiceId) return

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
                IF $subscription != NONE {
                    IF !record::exists($subscription) {
                        fn::http(404, "Payment event subscription not found.");
                    };
                    IF $paymentEvent.subscription != NONE AND $paymentEvent.subscription != $subscription {
                        fn::http(409, "Payment event is already linked to another subscription.");
                    };
                    IF $invoice != NONE AND $invoice.subscription != $subscription {
                        fn::http(409, "Payment event invoice does not belong to its subscription.");
                    };
                };
                IF $invoice != NONE {
                    IF !record::exists($invoice) {
                        fn::http(404, "Payment event invoice not found.");
                    };
                    IF $paymentEvent.invoice != NONE AND $paymentEvent.invoice != $invoice {
                        fn::http(409, "Payment event is already linked to another invoice.");
                    };
                };
                UPDATE $paymentEvent SET
                    subscription = IF $subscription = NONE THEN $paymentEvent.subscription ELSE $subscription END,
                    invoice = IF $invoice = NONE THEN $paymentEvent.invoice ELSE $invoice END;
            `)
            .addTransaction()
            .addParameter("eventId", eventId)
            .addRecord("subscription", links.subscriptionId)
            .addRecord("invoice", links.invoiceId)
            .execute()
    }

    async getInvoiceAdjustments(providerInvoiceId: string, invoiceId: string): Promise<Array<Pick<PaymentEvent, "event" | "resource">>> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT event, resource
                FROM paymentEvent
                WHERE resource.type = "payment_adjustment"
                AND (resource.invoiceId = $providerInvoiceId OR invoice = $invoice)
                ORDER BY receivedAt ASC;
            `)
            .addParameter("providerInvoiceId", providerInvoiceId)
            .addRecord("invoice", invoiceId)
            .queryAll<Pick<PaymentEvent, "event" | "resource">>()
    }

    async getCheckoutAdjustments(checkoutId: string): Promise<Array<Pick<PaymentEvent, "event" | "resource">>> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT event, resource
                FROM paymentEvent
                WHERE checkout = $checkout
                AND resource.type = "payment_adjustment"
                ORDER BY receivedAt ASC;
            `)
            .addRecord("checkout", checkoutId)
            .queryAll<Pick<PaymentEvent, "event" | "resource">>()
    }

    async isDuplicateEvent(error: unknown, eventId: string): Promise<boolean> {
        if (!isError(error) || error.statusCode !== 409) {
            return false
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    SELECT id
                    FROM paymentEvent
                    WHERE event.id = $eventId
                `)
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
