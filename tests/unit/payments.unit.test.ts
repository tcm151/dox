import { beforeEach, describe, expect, it, vi } from "vitest"
import { createError } from "h3"
import type { PaymentProvider } from "../../shared/types/payments"
import { stubDatabaseQuery } from "../utils/test-database-query"

type ProviderCheckout = Parameters<PaymentProvider["createCheckoutSession"]>[0]

function makeCheckout(id: string, mode: ProviderCheckout["mode"], items: ProviderCheckout["items"]): ProviderCheckout {
    return {
        id,
        user: "user:checkout-test" as ProviderCheckout["user"],
        provider: "test-provider",
        mode,
        items,
        status: "creating",
        total: items.reduce((total, item) => total + item.price * item.quantity, 0),
        currency: items[0].currency,
        createdAt: "2026-12-06T00:00:00.000Z",
        updatedAt: "2026-12-06T00:00:00.000Z",
    }
}

const { createSession, retrieveSession, parseEventNotification, stripeConstructor } = vi.hoisted(() => ({
    createSession: vi.fn(),
    retrieveSession: vi.fn(),
    parseEventNotification: vi.fn(),
    stripeConstructor: vi.fn(),
}))

vi.mock("stripe", () => ({
    default: stripeConstructor.mockImplementation(function () {
        return {
            checkout: { sessions: { create: createSession, retrieve: retrieveSession } },
            parseEventNotification,
        }
    }),
}))

import { PaymentService } from "../../server/utils/PaymentService"
import { StripePaymentProvider } from "../../server/utils/payments/StripePaymentProvider"

describe("PaymentService", () => {
    it("delegates the fixed one-time checkout through its provider", async () => {
        const checkout = makeCheckout("checkout:payment", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 500,
            quantity: 1,
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        let capturedCheckout: ProviderCheckout | undefined
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession(receivedCheckout) {
                capturedCheckout = receivedCheckout
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }
        const payments = new PaymentService(provider)

        const result = await payments.startCheckout("user:checkout-test", "payment")

        expect(capturedCheckout).toBe(checkout)
        expect(result).toEqual({ id: "session-1", url: "https://checkout.example.test/session" })
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[0].transaction).toBe(true)
        expect(databaseCalls[0].parameters.items).toEqual([{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 500,
            quantity: 1,
        }])
        expect(databaseCalls[0].parameters).toMatchObject({
            user: "user:checkout-test",
            provider: "test-provider",
            mode: "payment",
            currency: "cad",
        })
        expect(databaseCalls[0].parameters).not.toHaveProperty("total")
        expect(databaseCalls[1].sql).toContain('status = "open"')
    })

    it("delegates the fixed recurring checkout through its provider", async () => {
        const checkout = makeCheckout("checkout:subscription", "subscription", [{
            name: "ClassicForum monthly subscription sandbox prototype",
            currency: "cad",
            price: 500,
            quantity: 1,
            subscription: { interval: "month" },
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        let capturedCheckout: ProviderCheckout | undefined
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession(receivedCheckout) {
                capturedCheckout = receivedCheckout
                return { id: "session-2", url: "https://checkout.example.test/subscription" }
            },
            async getCheckoutSession() {
                return { mode: "subscription", status: "open", paid: false }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }
        const payments = new PaymentService(provider)

        const result = await payments.startCheckout("user:checkout-test", "subscription")

        expect(capturedCheckout).toBe(checkout)
        expect(result).toEqual({ id: "session-2", url: "https://checkout.example.test/subscription" })
        expect(databaseCalls[0].parameters.items).toEqual([{
            name: "ClassicForum monthly subscription sandbox prototype",
            currency: "cad",
            price: 500,
            quantity: 1,
            subscription: { interval: "month" },
        }])
    })

    it("resumes an open Checkout session", async () => {
        const checkout = {
            ...makeCheckout("checkout:open", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                currency: "cad",
                price: 100,
                quantity: 1,
            }]),
            providerCheckoutId: "cs_test_open",
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                createSessionCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getCheckoutSession() {
                return {
                    mode: "payment",
                    status: "open",
                    paid: false,
                    url: "https://checkout.example.test/resume",
                }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }

        await expect(new PaymentService(provider).resumeCheckout(
            "user:checkout-test",
            checkout.id,
        )).resolves.toEqual({
            status: "redirect",
            mode: "payment",
            url: "https://checkout.example.test/resume",
        })
        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].parameters).toMatchObject({
            checkoutId: checkout.id,
            user: "user:checkout-test",
            provider: "test-provider",
        })
    })

    it("marks an expired provider session without retrying it", async () => {
        const checkout = {
            ...makeCheckout("checkout:expired", "subscription", [{
                name: "ClassicForum monthly subscription sandbox prototype",
                currency: "cad",
                price: 100,
                quantity: 1,
                subscription: { interval: "month" as const },
            }]),
            providerCheckoutId: "cs_test_expired",
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                createSessionCalled = true
                return { id: "cs_test_retry", url: "https://checkout.example.test/retry" }
            },
            async getCheckoutSession() {
                return { mode: "subscription", status: "expired", paid: false }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.expired" } }
            },
        }

        await expect(new PaymentService(provider).resumeCheckout(
            "user:checkout-test",
            checkout.id,
        )).resolves.toEqual({
            status: "expired",
            mode: "subscription",
        })
        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain('status = "expired"')
    })

    it.each(["expired", "failed"] as const)("retries a %s checkout from its stored item snapshot", async (status) => {
        const items = [{
            name: "ClassicForum monthly subscription sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
            subscription: { interval: "month" as const },
        }]
        const checkout = {
            ...makeCheckout(`checkout:${status}`, "subscription", items),
            ...(status === "expired" ? { providerCheckoutId: "cs_test_expired" } : {}),
            status,
        }
        const retriedCheckout = makeCheckout("checkout:retry", "subscription", items)
        const databaseCalls = stubDatabaseQuery({
            queryOne: query => query.sql.includes("RETURN CREATE checkout") ? retriedCheckout : checkout,
            execute: () => [],
        })
        let createdCheckout: ProviderCheckout | undefined
        let providerReadSession = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession(receivedCheckout) {
                createdCheckout = receivedCheckout
                return { id: "cs_test_retry", url: "https://checkout.example.test/retry" }
            },
            async getCheckoutSession() {
                providerReadSession = true
                return { mode: "subscription", status: "expired", paid: false }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.expired" } }
            },
        }

        await expect(new PaymentService(provider).retryCheckout(
            "user:checkout-test",
            checkout.id,
        )).resolves.toEqual({
            status: "redirect",
            mode: "subscription",
            url: "https://checkout.example.test/retry",
        })
        expect(providerReadSession).toBe(false)
        expect(createdCheckout).toMatchObject({
            id: retriedCheckout.id,
            mode: "subscription",
            items,
        })
        expect(databaseCalls).toHaveLength(3)
        expect(databaseCalls[1].parameters).toMatchObject({
            user: "user:checkout-test",
            mode: "subscription",
            items,
            currency: "cad",
        })
        expect(databaseCalls[2].sql).toContain('status = "open"')
    })

    it("does not create another Checkout session when the existing session is complete", async () => {
        const checkout = {
            ...makeCheckout("checkout:complete", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                currency: "cad",
                price: 100,
                quantity: 1,
            }]),
            providerCheckoutId: "cs_test_complete",
            status: "open" as const,
        }
        stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                createSessionCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "complete", paid: true }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }

        await expect(new PaymentService(provider).resumeCheckout(
            "user:checkout-test",
            checkout.id,
        )).resolves.toEqual({
            status: "complete",
            mode: "payment",
            sessionId: "cs_test_complete",
        })
        expect(createSessionCalled).toBe(false)
    })

    it("rejects resuming or retrying a locally completed checkout", async () => {
        const checkout = {
            ...makeCheckout("checkout:complete", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                currency: "cad",
                price: 100,
                quantity: 1,
            }]),
            providerCheckoutId: "cs_test_complete",
            status: "complete" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let providerCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                providerCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getCheckoutSession() {
                providerCalled = true
                return { mode: "payment", status: "complete", paid: true }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }
        const payments = new PaymentService(provider)

        await expect(payments.resumeCheckout("user:checkout-test", checkout.id))
            .rejects.toMatchObject({ statusCode: 409 })
        await expect(payments.retryCheckout("user:checkout-test", checkout.id))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(providerCalled).toBe(false)
        expect(databaseCalls).toHaveLength(2)
    })

    it("rejects retrying an open checkout", async () => {
        const checkout = {
            ...makeCheckout("checkout:open", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                currency: "cad",
                price: 100,
                quantity: 1,
            }]),
            providerCheckoutId: "cs_test_open",
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                createSessionCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }

        await expect(new PaymentService(provider).retryCheckout("user:checkout-test", checkout.id))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
    })

    it("does not mark a checkout complete when its verified resource is unpaid", async () => {
        const checkout = {
            ...makeCheckout("checkout:payment", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                currency: "cad",
                price: 100,
                quantity: 1,
            }]),
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "complete", paid: false }
            },
            async confirmTransaction() {
                return {
                    event: { id: "evt_unpaid", type: "v1.checkout.session.completed" },
                    related: { id: "session-1", type: "checkout.session" },
                    providerCheckoutId: "session-1",
                    resource: {
                        type: "checkout_session",
                        id: "session-1",
                        mode: "payment",
                        status: "complete",
                        paid: false,
                        amountTotal: 100,
                        currency: "cad",
                    },
                }
            },
        }

        await new PaymentService(provider).confirmTransaction(Buffer.from("{}"), "test-signature")

        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain("CREATE paymentEvent")
        expect(databaseCalls[1].sql).not.toContain("UPDATE $checkout")
    })

    it("persists verified webhook metadata and links matching checkout sessions", async () => {
        const checkout = makeCheckout("checkout:matching", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        const rawBody = Buffer.from('{"id":"evt_test"}')
        let receivedBody: Uint8Array | undefined
        let receivedSignature: string | undefined
        const confirmation = {
            event: { id: "evt_test", type: "checkout.session.completed", time: "2026-12-06T14:00:00Z" },
            related: { id: "session-1", type: "checkout.session" },
            providerCheckoutId: "session-1",
            checkoutStatus: "complete" as const,
            resource: {
                type: "checkout_session" as const,
                id: "session-1",
                mode: "payment" as const,
                status: "complete" as const,
                paid: true,
                amountTotal: 500,
                currency: "cad",
            },
        }
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction(body, signature) {
                receivedBody = body
                receivedSignature = signature
                return confirmation
            },
        }

        const webhook = await new PaymentService(provider).confirmTransaction(rawBody, "test-signature")

        expect(receivedBody).toBe(rawBody)
        expect(receivedSignature).toBe("test-signature")
        expect(webhook).toEqual({
            duplicate: false,
            confirmation,
            checkout,
        })
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].parameters).toMatchObject({
            provider: "test-provider",
            checkout: "checkout:matching",
            event: { id: "evt_test", type: "checkout.session.completed", time: new Date("2026-12-06T14:00:00Z") },
            related: { id: "session-1", type: "checkout.session" },
            resource: confirmation.resource,
        })
        expect(databaseCalls[1].sql).toContain('status = "complete"')
        expect(databaseCalls[1].transaction).toBe(true)
    })

    it("marks a matching checkout expired from a verified expired resource", async () => {
        const checkout = makeCheckout("checkout:expired", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "expired", paid: false }
            },
            async confirmTransaction() {
                return {
                    event: { id: "evt_expired", type: "v1.checkout.session.expired" },
                    related: { id: "session-1", type: "checkout.session" },
                    providerCheckoutId: "session-1",
                    checkoutStatus: "expired",
                    resource: {
                        type: "checkout_session",
                        id: "session-1",
                        mode: "payment",
                        status: "expired",
                        paid: false,
                        amountTotal: 100,
                        currency: "cad",
                    },
                }
            },
        }

        await new PaymentService(provider).confirmTransaction(Buffer.from("{}"), "test-signature")

        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain('status = "expired"')
        expect(databaseCalls[1].transaction).toBe(true)
    })

    it("persists verified webhook events when no local checkout matches", async () => {
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => {
                throw createError({ statusCode: 404 })
            },
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction() {
                return {
                    event: { id: "evt_unmatched", type: "checkout.session.completed" },
                    related: { id: "session_without_checkout", type: "checkout.session" },
                    providerCheckoutId: "session_without_checkout",
                }
            },
        }

        const receipt = await new PaymentService(provider).confirmTransaction(Buffer.from("{}"), "test-signature")

        expect(receipt.duplicate).toBe(false)
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain("checkout = $checkout")
        expect(databaseCalls[1].sql).toContain("related = $related")
        expect(databaseCalls[1].sql).toContain("resource = $resource")
        expect(databaseCalls[1].parameters).toHaveProperty("checkout", undefined)
        expect(databaseCalls[1].parameters).toHaveProperty("resource", undefined)
    })

    it("does not look up a checkout for a verified invoice resource", async () => {
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction() {
                return {
                    event: { id: "evt_invoice", type: "v1.invoice.paid" },
                    related: { id: "in_test_invoice", type: "invoice" },
                    resource: {
                        type: "invoice",
                        id: "in_test_invoice",
                        status: "paid",
                        paid: true,
                        amountPaid: 500,
                        currency: "cad",
                        billingReason: "subscription_cycle",
                    },
                }
            },
        }

        const receipt = await new PaymentService(provider).confirmTransaction(Buffer.from("{}"), "test-signature")

        expect(receipt.checkout).toBeUndefined()
        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].sql).toContain("CREATE paymentEvent")
        expect(databaseCalls[0].sql).toContain("checkout = $checkout")
        expect(databaseCalls[0].parameters).toHaveProperty("checkout", undefined)
    })

    it("acknowledges a duplicate verified event after confirming its stored identity", async () => {
        const databaseCalls = stubDatabaseQuery({
            execute: () => {
                throw createError({ statusCode: 409 })
            },
            queryOne: () => ({ id: "paymentEvent:existing" }),
        })
        const event = { event: { id: "evt_duplicate", type: "checkout.completed" } }
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction() {
                return event
            },
        }

        const receipt = await new PaymentService(provider).confirmTransaction(Buffer.from("{}"), "test-signature")

        expect(receipt).toEqual({
            duplicate: true,
            confirmation: event,
            checkout: undefined,
        })
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain("event.id = $eventId")
    })

    it("persists out-of-order verified events without applying payment state", async () => {
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })
        const events = [
            { event: { id: "evt_newer", type: "v1.checkout.session.completed", time: "2026-12-06T14:00:00Z" } },
            { event: { id: "evt_older", type: "v1.checkout.session.expired", time: "2026-12-06T13:59:00Z" } },
        ]
        const provider: PaymentProvider = {
            id: "test-provider",
            async createCheckoutSession() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getCheckoutSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmTransaction() {
                const event = events.shift()
                if (!event) throw new Error("No test webhook event remains.")
                return event
            },
        }
        const payments = new PaymentService(provider)

        const newer = await payments.confirmTransaction(Buffer.from("newer"), "signature")
        const older = await payments.confirmTransaction(Buffer.from("older"), "signature")

        expect([newer.confirmation.event.id, older.confirmation.event.id]).toEqual(["evt_newer", "evt_older"])
        expect([newer.duplicate, older.duplicate]).toEqual([false, false])
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[0].parameters).toMatchObject({ event: { id: "evt_newer" } })
        expect(databaseCalls[1].parameters).toMatchObject({ event: { id: "evt_older" } })
        expect(databaseCalls[0].parameters).toHaveProperty("checkout", undefined)
        expect(databaseCalls[0].parameters).toHaveProperty("related", undefined)
        expect(databaseCalls[0].parameters).toHaveProperty("resource", undefined)
        expect(databaseCalls.every(call => call.sql.includes("CREATE paymentEvent"))).toBe(true)
        expect(databaseCalls.some(call => call.sql.includes("UPDATE checkout"))).toBe(false)
    })
})

describe("StripePaymentProvider", () => {
    beforeEach(() => {
        createSession.mockReset()
        retrieveSession.mockReset()
        parseEventNotification.mockReset()
        stripeConstructor.mockClear()
    })

    it.each(["", "sk_live_example", "rk_live_example", "invalid"])("rejects non-test credentials: %s", (secretKey) => {
        expect(() => new StripePaymentProvider(secretKey, "whsec_test_example")).toThrow("test-mode secret key")
        expect(createSession).not.toHaveBeenCalled()
    })

    it("maps the provider contract to a card Checkout Session", async () => {
        createSession.mockResolvedValue({
            id: "cs_test_payment",
            url: "https://checkout.stripe.test/session",
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example", "https://forum.example.test/")

        const result = await provider.createCheckoutSession(makeCheckout("checkout:payment", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
        }]))

        expect(result).toEqual({
            id: "cs_test_payment",
            url: "https://checkout.stripe.test/session",
        })
        expect(stripeConstructor).toHaveBeenCalledWith("sk_test_example", {
            apiVersion: "2026-11-18.endive",
        })
        expect(provider.id).toBe("stripe")
        expect(createSession).toHaveBeenCalledWith({
            mode: "payment",
            allowed_payment_method_types: ["card"],
            line_items: [{
                price_data: {
                    currency: "cad",
                    product_data: { name: "ClassicForum payment sandbox prototype" },
                    unit_amount: 100,
                },
                quantity: 1,
            }],
            success_url: "https://forum.example.test/developer/payments?checkout=success&mode=payment&session_id={CHECKOUT_SESSION_ID}",
            cancel_url: "https://forum.example.test/developer/payments?checkout=cancelled&mode=payment",
        }, { idempotencyKey: "checkout:payment" })
    })

    it("maps recurring cart items to a monthly Subscription Checkout Session", async () => {
        createSession.mockResolvedValue({
            id: "cs_test_subscription",
            url: "https://checkout.stripe.test/subscription",
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example", "https://forum.example.test/")

        const result = await provider.createCheckoutSession(makeCheckout("checkout:subscription", "subscription", [{
            name: "ClassicForum monthly subscription sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
            subscription: { interval: "month" },
        }]))

        expect(result).toEqual({
            id: "cs_test_subscription",
            url: "https://checkout.stripe.test/subscription",
        })
        expect(createSession).toHaveBeenCalledWith({
            mode: "subscription",
            allowed_payment_method_types: ["card"],
            line_items: [{
                price_data: {
                    currency: "cad",
                    product_data: { name: "ClassicForum monthly subscription sandbox prototype" },
                    unit_amount: 100,
                    recurring: { interval: "month" },
                },
                quantity: 1,
            }],
            success_url: "https://forum.example.test/developer/payments?checkout=success&mode=subscription&session_id={CHECKOUT_SESSION_ID}",
            cancel_url: "https://forum.example.test/developer/payments?checkout=cancelled&mode=subscription",
        }, { idempotencyKey: "checkout:subscription" })
    })

    it("requires a public base URL before creating a Checkout Session", async () => {
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        await expect(provider.createCheckoutSession(makeCheckout("checkout:missing-base-url", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
        }]))).rejects.toThrow("public base URL")
        expect(createSession).not.toHaveBeenCalled()
    })

    it("rejects a Checkout Session without a hosted URL", async () => {
        createSession.mockResolvedValue({ id: "cs_test_payment", url: null })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example", "https://forum.example.test")

        await expect(provider.createCheckoutSession(makeCheckout("checkout:missing-url", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
        }]))).rejects.toThrow("Stripe did not return a Checkout URL")
    })

    it("retrieves sandbox Checkout confirmation from Stripe", async () => {
        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            livemode: false,
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        await expect(provider.getCheckoutSession("cs_test_payment")).resolves.toEqual({
            mode: "payment",
            status: "complete",
            paid: true,
        })
        expect(retrieveSession).toHaveBeenCalledWith("cs_test_payment")
    })

    it("returns the hosted URL for an open Checkout session", async () => {
        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "open",
            payment_status: "unpaid",
            livemode: false,
            url: "https://checkout.stripe.test/resume",
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        await expect(provider.getCheckoutSession("cs_test_open")).resolves.toEqual({
            mode: "payment",
            status: "open",
            paid: false,
            url: "https://checkout.stripe.test/resume",
        })
    })

    it("does not confirm unpaid or live-mode sessions", async () => {
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")
        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "complete",
            payment_status: "unpaid",
            livemode: false,
        })
        await expect(provider.getCheckoutSession("cs_test_unpaid")).resolves.toMatchObject({ paid: false })

        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            livemode: true,
        })
        await expect(provider.getCheckoutSession("cs_live_payment")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned invalid Checkout Session data.",
        })
    })

    it.each([
        ["mode", { mode: "setup", status: "complete", payment_status: "paid", livemode: false }],
        ["status", { mode: "payment", status: "processing", payment_status: "paid", livemode: false }],
        ["payment status", { mode: "payment", status: "complete", payment_status: "processing", livemode: false }],
    ])("rejects an unsupported Stripe Checkout Session %s as a server error", async (_field, session) => {
        retrieveSession.mockResolvedValue(session)
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        await expect(provider.getCheckoutSession("cs_test_invalid")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned invalid Checkout Session data.",
        })
    })

    it("allows Checkout without a webhook secret", async () => {
        createSession.mockResolvedValue({
            id: "cs_test_payment",
            url: "https://checkout.stripe.test/session",
        })
        const provider = new StripePaymentProvider("sk_test_example", "", "https://forum.example.test")

        await expect(provider.createCheckoutSession(makeCheckout("checkout:payment", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            currency: "cad",
            price: 100,
            quantity: 1,
        }]))).resolves.toEqual({
            id: "cs_test_payment",
            url: "https://checkout.stripe.test/session",
        })
    })

    it("requires a webhook secret to verify webhook events", async () => {
        const provider = new StripePaymentProvider("sk_test_example", "")

        await expect(provider.confirmTransaction(Buffer.from("{}"), "test-signature")).rejects.toMatchObject({
            statusCode: 503,
            statusMessage: "The Stripe webhook secret is not configured.",
        })
        expect(parseEventNotification).not.toHaveBeenCalled()
    })

    it("returns the normalized envelope and related object of a verified event", async () => {
        const session = {
            object: "checkout.session",
            id: "cs_test_session",
            livemode: false,
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            amount_total: 500,
            currency: "cad",
            customer: "cus_test_customer",
            subscription: null,
        }
        parseEventNotification.mockReturnValue({
            id: "evt_test_webhook",
            type: "v1.checkout.session.completed",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: "cs_test_session",
                type: "checkout.session",
                url: "/v1/checkout/sessions/cs_test_session",
            },
            fetchRelatedObject: vi.fn().mockResolvedValue(session),
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")
        const rawBody = Buffer.from('{"id":"evt_test_webhook","object":"v2.core.event","type":"v1.checkout.session.completed","created":"2026-12-06T12:00:00.000Z","livemode":false,"related_object":{"id":"cs_test_session","type":"checkout.session","url":"/v1/checkout/sessions/cs_test_session"}}')

        await expect(provider.confirmTransaction(rawBody, "test-signature")).resolves.toEqual({
            event: {
                id: "evt_test_webhook",
                type: "v1.checkout.session.completed",
                time: "2026-12-06T12:00:00.000Z",
            },
            related: {
                id: "cs_test_session",
                type: "checkout.session",
            },
            providerCheckoutId: "cs_test_session",
            checkoutStatus: "complete",
            resource: {
                type: "checkout_session",
                id: "cs_test_session",
                mode: "payment",
                status: "complete",
                paid: true,
                amountTotal: 500,
                currency: "cad",
                customerId: "cus_test_customer",
            },
        })
        expect(parseEventNotification).toHaveBeenCalledWith(rawBody, "test-signature", "whsec_test_example")
    })

    it.each([
        ["expired Checkout Session", "v1.checkout.session.expired", "expired", "unpaid", "expired"],
        ["unpaid completed Checkout Session", "v1.checkout.session.completed", "complete", "unpaid", undefined],
    ] as const)("normalizes the provider checkout status for a %s", async (
        _description,
        eventType,
        status,
        paymentStatus,
        expectedCheckoutStatus,
    ) => {
        const session = {
            object: "checkout.session",
            id: "cs_test_status",
            livemode: false,
            mode: "payment",
            status,
            payment_status: paymentStatus,
            amount_total: 500,
            currency: "cad",
            customer: null,
            subscription: null,
        }
        parseEventNotification.mockReturnValue({
            id: "evt_test_status",
            type: eventType,
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: session.id,
                type: "checkout.session",
                url: `/v1/checkout/sessions/${session.id}`,
            },
            fetchRelatedObject: vi.fn().mockResolvedValue(session),
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        const confirmation = await provider.confirmTransaction(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation.providerCheckoutId).toBe(session.id)
        if (expectedCheckoutStatus) {
            expect(confirmation.checkoutStatus).toBe(expectedCheckoutStatus)
        }
        else {
            expect(confirmation).not.toHaveProperty("checkoutStatus")
        }
    })

    it("retrieves and normalizes invoice-paid resources for membership workflows", async () => {
        const invoice = {
            object: "invoice",
            id: "in_test_invoice",
            livemode: false,
            status: "paid",
            amount_paid: 500,
            currency: "cad",
            customer: "cus_test_customer",
            billing_reason: "subscription_cycle",
            parent: {
                subscription_details: { subscription: "sub_test_membership" },
            },
        }
        parseEventNotification.mockReturnValue({
            id: "evt_invoice_paid",
            type: "v1.invoice.paid",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: invoice.id, type: "invoice", url: `/v1/invoices/${invoice.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue(invoice),
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        await expect(provider.confirmTransaction(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).resolves.toMatchObject({
            event: { id: "evt_invoice_paid", type: "v1.invoice.paid" },
            resource: {
                type: "invoice",
                id: invoice.id,
                status: "paid",
                paid: true,
                amountPaid: 500,
                currency: "cad",
                customerId: "cus_test_customer",
                subscriptionId: "sub_test_membership",
                billingReason: "subscription_cycle",
            },
        })
    })

    it("retrieves subscription state and rejects live-mode related resources", async () => {
        const subscription = {
            object: "subscription",
            id: "sub_test_membership",
            livemode: false,
            status: "active",
            customer: "cus_test_customer",
            cancel_at_period_end: true,
            cancel_at: null,
            canceled_at: null,
            items: { data: [{ current_period_end: 1798761600 }] },
        }
        parseEventNotification.mockReturnValue({
            id: "evt_subscription_updated",
            type: "v1.customer.subscription.updated",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: subscription.id, type: "subscription", url: `/v1/subscriptions/${subscription.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue(subscription),
        })
        const provider = new StripePaymentProvider("sk_test_example", "whsec_test_example")

        await expect(provider.confirmTransaction(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).resolves.toMatchObject({
            resource: {
                type: "subscription",
                id: subscription.id,
                status: "active",
                customerId: "cus_test_customer",
                cancelAtPeriodEnd: true,
                currentPeriodEnd: 1798761600,
            },
        })

        parseEventNotification.mockReturnValue({
            id: "evt_live_invoice",
            type: "v1.invoice.paid",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: "in_live_invoice", type: "invoice", url: "/v1/invoices/in_live_invoice" },
            fetchRelatedObject: vi.fn().mockResolvedValue({
                object: "invoice",
                id: "in_live_invoice",
                livemode: true,
                status: "paid",
                amount_paid: 500,
                currency: "cad",
                customer: "cus_test_customer",
                billing_reason: "subscription_cycle",
                parent: null,
            }),
        })

        await expect(provider.confirmTransaction(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned a live-mode Invoice.",
        })
    })
})
