import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { createError } from "h3"
import { RecordId } from "surrealdb"
import type { PaymentProvider, Product, ProviderCheckoutSnapshot } from "../../shared/types/payments"
import type { PaymentAdjustmentReview } from "../../shared/types/requests"
import { httpError } from "../../server/utils/httpError"
import { stubDatabaseQuery } from "../utils/test-database-query"
import { CheckoutManager } from "../../server/utils/payments/CheckoutManager"
import { SettingsManager } from "../../server/utils/repos/SettingsManager"
import { CancellationManager } from "../../server/utils/payments/CancellationManager"
import { PaymentEventManager } from "../../server/utils/payments/PaymentEventManager"
import { ProductManager } from "../../server/utils/payments/ProductManager"
import { RefundManager } from "../../server/utils/payments/RefundManager"
import { SubscriptionManager } from "../../server/utils/payments/SubscriptionManager"
import { isWithinRefundWindow } from "../../app/utils/refunds"

beforeEach(() => {
    vi.stubGlobal("httpError", httpError)
})

afterEach(() => {
    vi.unstubAllGlobals()
})

type RefundContext = Awaited<ReturnType<RefundManager["reserveRefund"]>>
type RefundReview = Extract<PaymentAdjustmentReview, { kind: "voluntary_refund" }>
type CancellationReview = Extract<PaymentAdjustmentReview, { kind: "membership_cancellation" }>

type ProviderCheckout = Parameters<PaymentProvider["startPayment"]>[0]

function makePaymentRuntimeConfig(provider = "test-provider") {
    return {
        payments: { provider, currency: "cad" },
        stripe: { secretKey: "sk_test_example", webhookSecret: "whsec_test_example" },
        public: { baseUrl: "https://forum.example.test" },
    }
}

function makeCheckout(id: string, mode: ProviderCheckout["mode"], items: ProviderCheckout["items"], currency = "cad"): ProviderCheckout {
    return {
        id,
        user: "user:checkout-test" as ProviderCheckout["user"],
        provider: {},
        mode,
        items,
        status: "creating",
        total: items.reduce((total, item) => total + item.price * item.quantity, 0),
        currency,
        createdAt: "2026-12-06T00:00:00.000Z",
    }
}

function makeTokenPackageProduct(multiplier: number): Product {
    const tokens = 1024 * multiplier
    return {
        id: `product:token_package_${multiplier}_v1`,
        type: "tokens",
        status: "active",
        key: `token-package-${multiplier}`,
        version: 1,
        name: `${tokens.toLocaleString("en-CA")} tokens`,
        price: 500 * multiplier,
        billing: { mode: "payment" },
        fulfillment: { tokens },
        createdAt: "2026-12-06T00:00:00.000Z",
    }
}

function allowTokenPurchases() {
    const canPurchaseTokens = vi.spyOn(SettingsManager, "canPurchaseTokens").mockResolvedValue()
    onTestFinished(() => canPurchaseTokens.mockRestore())
}

function allowMembershipPurchases() {
    const canPurchaseMemberships = vi.spyOn(SettingsManager, "canPurchaseMemberships").mockResolvedValue()
    onTestFinished(() => canPurchaseMemberships.mockRestore())
}

const {
    createSession,
    retrieveSession,
    listCheckoutSessions,
    retrieveInvoice,
    retrieveCharge,
    listCharges,
    listInvoicePayments,
    createRefund,
    listRefunds,
    retrieveRefund,
    updateSubscription,
    cancelProviderSubscription,
    parseEventNotification,
    expireSession,
    stripeConstructor,
} = vi.hoisted(() => ({
    createSession: vi.fn(),
    retrieveSession: vi.fn(),
    listCheckoutSessions: vi.fn(),
    expireSession: vi.fn(),
    retrieveInvoice: vi.fn(),
    retrieveCharge: vi.fn(),
    listCharges: vi.fn(),
    listInvoicePayments: vi.fn(),
    createRefund: vi.fn(),
    listRefunds: vi.fn(),
    retrieveRefund: vi.fn(),
    updateSubscription: vi.fn(),
    cancelProviderSubscription: vi.fn(),
    parseEventNotification: vi.fn(),
    stripeConstructor: vi.fn(),
}))

vi.mock("stripe", () => ({
    default: stripeConstructor.mockImplementation(function () {
        return {
            checkout: { sessions: { create: createSession, retrieve: retrieveSession, list: listCheckoutSessions, expire: expireSession } },
            charges: { retrieve: retrieveCharge, list: listCharges },
            invoices: { retrieve: retrieveInvoice },
            invoicePayments: { list: listInvoicePayments },
            refunds: { create: createRefund, list: listRefunds, retrieve: retrieveRefund },
            subscriptions: { update: updateSubscription, cancel: cancelProviderSubscription },
            parseEventNotification,
        }
    }),
}))

import { PaymentService } from "../../server/utils/payments/PaymentService"
import { StripePaymentProvider } from "../../server/utils/payments/StripePaymentProvider"

function makeStripeProvider(options: {
    secretKey?: string
    webhookSecret?: string
    publicBaseUrl?: string
} = {}) {
    return new StripePaymentProvider({
        secretKey: options.secretKey ?? "sk_test_example",
        webhookSecret: options.webhookSecret ?? "whsec_test_example",
        publicBaseUrl: options.publicBaseUrl ?? "",
    })
}

function makePaymentService(provider: PaymentProvider = makeStripeProvider()) {
    return new PaymentService(provider, { currency: "cad" })
}

describe("Payment time-dependent operations", () => {
    it("enforces the refund window at its 48-hour boundary", () => {
        vi.useFakeTimers()
        try {
            vi.setSystemTime(new Date("2027-04-18T23:59:59.000Z"))
            expect(isWithinRefundWindow("2027-04-17T00:00:00.000Z")).toBe(true)
            vi.setSystemTime(new Date("2027-04-19T00:00:00.000Z"))
            expect(isWithinRefundWindow("2027-04-17T00:00:00.000Z")).toBe(true)
            vi.setSystemTime(new Date("2027-04-19T00:00:01.000Z"))
            expect(isWithinRefundWindow("2027-04-17T00:00:00.000Z")).toBe(false)
        }
        finally {
            vi.useRealTimers()
        }
    })

    it("uses the supplied time for refund and membership eligibility queries", async () => {
        const now = new Date("2027-04-17T00:00:00.000Z")
        let queryCount = 0
        const checkoutCalls = stubDatabaseQuery({
            queryValue: () => queryCount++ === 0 ? { id: "paymentAdjustment:test" } : {},
        })

        await new RefundManager("cad", now).reserveRefund("checkout:test", "user:test")

        expect(checkoutCalls[0].sql).toContain("$checkout.completedAt < $now - 48h")
        expect(checkoutCalls[0].parameters.now).toEqual(now)

        queryCount = 0
        const invoiceCalls = stubDatabaseQuery({
            queryValue: () => queryCount++ === 0 ? { id: "paymentAdjustment:test" } : {},
        })

        await new RefundManager("cad", now).reserveRefund("subscriptionInvoice:test", "user:test")

        expect(invoiceCalls[0].sql).toContain("$invoice.paidAt < $now - 48h")
        expect(invoiceCalls[0].parameters.now).toEqual(now)

        const subscriptionCalls = stubDatabaseQuery({
            queryOptional: () => undefined,
            execute: () => [],
        })
        const subscriptions = new SubscriptionManager()

        await subscriptions.hasActiveMembership("user:test", now)
        await subscriptions.cleanupExpired(now)
        await subscriptions.updateSubscriptionPeriod("subscription:test", "invoice:test", now)

        expect(subscriptionCalls[0].sql).toContain("expiresAt > $now")
        expect(subscriptionCalls[1].sql).toContain("expiresAt <= $now")
        expect(subscriptionCalls[2].sql).toContain("$invoice.periodEnd <= $now")
        expect(subscriptionCalls.map(call => call.parameters.now)).toEqual([now, now, now])
    })
})

describe("Payment provider integration boundary", () => {
    it("locks the configured provider transactionally", async () => {
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })

        await PaymentService.ensureProviderConfigured(makePaymentRuntimeConfig("stripe"))

        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0]).toMatchObject({
            parameters: { provider: "stripe" },
            transaction: true,
        })
        expect(databaseCalls[0].sql).toContain("appSettings:default.payments.provider != $provider")
    })

    it("does not lock an unsupported provider", async () => {
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })

        await expect(PaymentService.ensureProviderConfigured(makePaymentRuntimeConfig("unsupported")))
            .rejects.toThrow("configured payment provider is not supported")
        expect(databaseCalls).toHaveLength(0)
    })

    it("resolves and constructs the configured Stripe provider", async () => {
        const runtimeConfig = makePaymentRuntimeConfig("stripe")
        stripeConstructor.mockClear()

        PaymentService.fromRuntimeConfig(runtimeConfig)

        expect(stripeConstructor).toHaveBeenCalledWith("sk_test_example", {
            apiVersion: "2026-11-18.endive",
        })

        const databaseCalls = stubDatabaseQuery({ queryAll: () => [] })
        await new CheckoutManager().getUserCheckoutHistory("user:checkout-test")
        await new CheckoutManager().getUserCheckoutHistory("user:checkout-test")
        expect(databaseCalls[0]?.sql).not.toContain("provider.id")
        expect(databaseCalls[1]?.sql).not.toContain("provider.id")
    })

    it("rejects an unsupported configured provider", () => {
        const runtimeConfig = makePaymentRuntimeConfig("unsupported")
        stripeConstructor.mockClear()

        expect(() => PaymentService.fromRuntimeConfig(runtimeConfig)).toThrow("configured payment provider is not supported")
        expect(stripeConstructor).not.toHaveBeenCalled()
    })

    it("rejects a missing configured provider", () => {
        expect(() => PaymentService.fromRuntimeConfig(makePaymentRuntimeConfig(" "))).toThrow(expect.objectContaining({
            statusCode: 503,
            statusMessage: "A payment provider must be configured.",
        }))
    })

    it("accepts valid Checkout configuration and constructs the Stripe provider", () => {
        stripeConstructor.mockClear()
        const runtimeConfig = makePaymentRuntimeConfig("stripe")

        PaymentService.fromCheckoutRuntimeConfig(runtimeConfig)

        expect(stripeConstructor).toHaveBeenCalledWith("sk_test_example", {
            apiVersion: "2026-11-18.endive",
        })
    })

    it("requires a test-mode key, webhook secret, and secure public base URL for Checkout", () => {
        const runtimeConfig = makePaymentRuntimeConfig("stripe")
        runtimeConfig.stripe.secretKey = ""
        expect(() => PaymentService.assertCheckoutReady(runtimeConfig)).toThrow("test-mode secret key")

        runtimeConfig.stripe.secretKey = "sk_test_example"
        runtimeConfig.stripe.webhookSecret = ""
        expect(() => PaymentService.assertCheckoutReady(runtimeConfig)).toThrow("webhook signing secret")

        runtimeConfig.stripe.webhookSecret = "whsec_test_example"
        runtimeConfig.public.baseUrl = "not-a-url"
        expect(() => PaymentService.assertCheckoutReady(runtimeConfig)).toThrow("valid public base URL")

        runtimeConfig.public.baseUrl = "http://forum.example.test"
        expect(() => PaymentService.assertCheckoutReady(runtimeConfig)).toThrow("HTTPS base URL")

        runtimeConfig.public.baseUrl = "http://localhost:8000"
        expect(() => PaymentService.assertCheckoutReady(runtimeConfig)).not.toThrow()
    })

    it("keeps non-Checkout payment management available without a webhook secret", () => {
        const runtimeConfig = makePaymentRuntimeConfig("stripe")
        runtimeConfig.stripe.webhookSecret = ""

        expect(() => PaymentService.fromRuntimeConfig(runtimeConfig)).not.toThrow()
        expect(() => PaymentService.fromCheckoutRuntimeConfig(runtimeConfig)).toThrow("webhook signing secret")
    })

    it("rejects unsupported payment currencies before enabling Checkout", () => {
        const runtimeConfig = makePaymentRuntimeConfig("stripe")
        runtimeConfig.payments.currency = "zzz"

        expect(() => PaymentService.assertCheckoutReady(runtimeConfig)).toThrow(expect.objectContaining({
            statusCode: 503,
            statusMessage: "The configured payment currency must be a supported currency code.",
        }))
    })
})

describe("PaymentService recovery orchestration", () => {
    it.each([
        { operationKind: null, statusMessage: "Payment operation not found." },
        { operationKind: "provider_adjustment", statusMessage: "Local payment operation not found." },
    ])("rejects recovery for operation kind $operationKind without constructing another provider", async ({ operationKind, statusMessage }) => {
        const databaseCalls = stubDatabaseQuery({ queryValue: () => operationKind })
        const payments = makePaymentService()
        const providerConstructionsBefore = stripeConstructor.mock.calls.length

        await expect(payments.resolveRecovery(
            "paymentAdjustment:recovery-test",
            "user:recovery-admin",
            "no_action",
        )).rejects.toMatchObject({ statusCode: 404, statusMessage })

        expect(databaseCalls).toHaveLength(1)
        expect(stripeConstructor).toHaveBeenCalledTimes(providerConstructionsBefore)
    })
})

describe("CheckoutManager", () => {
    it("delegates product reference table validation to the database", async () => {
        const item = {
            name: "Invalid product",
            price: 500,
            quantity: 1,
            product: "user:wrong_table" as NonNullable<ProviderCheckout["items"][number]["product"]>,
        }
        const checkout = makeCheckout("checkout:invalid-product", "payment", [item])
        allowTokenPurchases()
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })

        await expect(new CheckoutManager().createProductCheckout({
            userId: "user:checkout-test",
            items: [item],
            currency: "cad",
        })).resolves.toEqual(checkout)

        expect(databaseCalls[0]?.parameters.items).toEqual([{
            ...item,
            product: new RecordId("user", "wrong_table"),
        }])
    })

    it("stores the provider subscription ID on a completed subscription checkout", async () => {
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })
        const manager = new CheckoutManager()

        await manager.completeCheckout({
            event: { id: "evt_membership_complete", type: "v1.checkout.session.completed" },
            resource: {
                type: "checkout_session",
                id: "cs_test_membership",
                mode: "subscription",
                status: "complete",
                paid: true,
                amountTotal: 500,
                currency: "cad",
                subscriptionId: "sub_test_membership",
            },
        }, { id: "checkout:membership", mode: "subscription" })

        expect(databaseCalls[0].sql).toContain("provider.subscriptionId = $subscriptionId")
        expect(databaseCalls[0].parameters.subscriptionId).toBe("sub_test_membership")
        expect(databaseCalls[0].transaction).toBe(true)
    })
})

describe("SubscriptionManager checkout lookup", () => {
    it("returns no match for missing checkout references", async () => {
        const databaseCalls = stubDatabaseQuery({ queryOptional: () => undefined })
        const manager = new SubscriptionManager()

        await expect(manager.findCheckout("checkout:missing")).resolves.toBeUndefined()
        await expect(manager.findCheckout(undefined, "sub_missing")).resolves.toBeUndefined()
        await expect(manager.getSubscriptionForCheckout("checkout:missing")).resolves.toBeUndefined()

        expect(databaseCalls).toHaveLength(3)
    })
})

describe("SubscriptionManager membership purchase", () => {
    it.each(["week", "month", "year"] as const)("creates a checkout using the %s membership interval", async (interval) => {
        const membership: Product = {
            id: "product:community_membership_v1",
            type: "membership",
            status: "active",
            key: "community-membership",
            version: 1,
            name: "Community membership",
            price: 500,
            billing: { mode: "subscription", interval },
            fulfillment: { tier: "subscriptionTier:basic" },
            createdAt: "2026-12-06T00:00:00.000Z",
        }
        const databaseCalls = stubDatabaseQuery({ queryAll: () => [membership] })

        await expect(new SubscriptionManager().prepareMembershipCheckout(
            "user:membership-test",
            membership.id,
        )).resolves.toEqual({
            userId: "user:membership-test",
            item: {
                name: "Community membership",
                price: 500,
                quantity: 1,
                product: membership.id,
                type: "membership",
                fulfillment: { tier: "subscriptionTier:basic" },
                status: "pending",
                subscription: { interval },
            },
        })
        expect(databaseCalls[0].parameters.productIds).toEqual([membership.id])
    })
})

describe("PaymentService", () => {
    it("diagnoses a paid provider Checkout without changing canonical state", async () => {
        const checkout = {
            ...makeCheckout("checkout:diagnostic", "subscription", [{
                name: "Community membership",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" },
            }]),
            provider: { sessionId: "cs_test_diagnostic" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryOptional: () => undefined,
        })
        const inspectSession = vi.spyOn(StripePaymentProvider.prototype, "inspectCheckoutSession").mockResolvedValue({
            id: "cs_test_diagnostic",
            mode: "subscription",
            status: "complete",
            paid: true,
            amountTotal: 500,
            currency: "cad",
            checkoutId: checkout.id,
            subscriptionId: "sub_test_diagnostic",
            matchesCheckout: true,
        })
        onTestFinished(() => inspectSession.mockRestore())

        const diagnostic = await makePaymentService().getCheckoutDiagnostic(checkout.id)

        expect(diagnostic).toMatchObject({
            local: {
                checkoutId: checkout.id,
                checkoutStatus: "open",
                localSubscriptionExists: false,
            },
            provider: {
                sessionId: "cs_test_diagnostic",
                status: "complete",
                paid: true,
            },
            finding: "paid_checkout_waiting_for_signed_event",
            nextAction: "resend_signed_provider_event",
        })
        expect(inspectSession).toHaveBeenCalledWith(checkout)
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls.every(call => !call.transaction && !/\b(CREATE|UPDATE|DELETE)\b/.test(call.sql))).toBe(true)
    })

    it("does not recommend event redelivery when the provider reports a Checkout mismatch", async () => {
        const checkout = {
            ...makeCheckout("checkout:diagnostic-mismatch", "payment", [{
                name: "Token package",
                price: 500,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_diagnostic_mismatch" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryOptional: () => undefined,
        })
        const inspectSession = vi.spyOn(StripePaymentProvider.prototype, "inspectCheckoutSession").mockResolvedValue({
            id: "cs_test_diagnostic_mismatch",
            mode: "payment",
            status: "complete",
            paid: true,
            amountTotal: 500,
            currency: "cad",
            checkoutId: checkout.id,
            matchesCheckout: false,
        })
        onTestFinished(() => inspectSession.mockRestore())

        const diagnostic = await makePaymentService().getCheckoutDiagnostic(checkout.id)

        expect(diagnostic).toMatchObject({
            finding: "provider_session_mismatch",
            nextAction: "investigate_before_retry",
        })
        expect(databaseCalls.every(call => !call.transaction && !/\b(CREATE|UPDATE|DELETE)\b/.test(call.sql))).toBe(true)
    })

    it("creates token checkouts from server-owned product snapshots", async () => {
        const checkout = makeCheckout("checkout:tokens", "payment", [
            {
                name: "2,048 tokens",
                price: 1000,
                quantity: 1,
                product: "product:token_package_2_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
                type: "tokens",
                fulfillment: { tokens: 2048 },
                status: "pending",
            },
            {
                name: "1,024 tokens",
                price: 500,
                quantity: 2,
                product: "product:token_package_1_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
                type: "tokens",
                fulfillment: { tokens: 1024 },
                status: "pending",
            },
        ])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryAll: () => [makeTokenPackageProduct(2), makeTokenPackageProduct(1)],
            queryValue: () => ({ tokens: 0 }),
            execute: () => [],
        })
        let capturedCheckout: ProviderCheckout | undefined
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment(receivedCheckout) {
                capturedCheckout = receivedCheckout
                return { id: "session-tokens", url: "https://checkout.example.test/tokens" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_tokens", type: "checkout.session.completed" } }
            },
        }

        allowTokenPurchases()
        await expect(makePaymentService(provider).createTokenCheckout("user:checkout-test", [
            { product: "product:token_package_2_v1", quantity: 1 },
            { product: "product:token_package_1_v1", quantity: 2 },
        ]))
            .resolves.toEqual({ id: "session-tokens", url: "https://checkout.example.test/tokens" })

        expect(capturedCheckout).toBe(checkout)
        expect(databaseCalls).toHaveLength(4)
        expect(databaseCalls[0].sql).toContain("FROM product")
        expect(databaseCalls[0].parameters.productIds).toEqual([
            "product:token_package_2_v1",
            "product:token_package_1_v1",
        ])
        expect(databaseCalls[1]).toMatchObject({
            transaction: true,
            parameters: {
                user: "user:checkout-test",
                tokenBalanceLimit: 65536,
                tokens: 4096,
            },
        })
        expect(databaseCalls[1].sql).toContain("$user.tokens + $tokens > $tokenBalanceLimit")
        expect(databaseCalls[2].sql).toContain("RETURN CREATE checkout")
        expect(databaseCalls[2].parameters).toMatchObject({
            user: "user:checkout-test",
            currency: "cad",
        })
        expect(databaseCalls[2].parameters).not.toHaveProperty("provider")
        expect(databaseCalls[2].sql).toContain('mode = "payment"')
        expect(databaseCalls[2].parameters.items).toMatchObject([
            { name: "2,048 tokens", price: 1000, quantity: 1, type: "tokens", fulfillment: { tokens: 2048 }, status: "pending" },
            { name: "1,024 tokens", price: 500, quantity: 2, type: "tokens", fulfillment: { tokens: 1024 }, status: "pending" },
        ])
        expect(databaseCalls[3].sql).toContain('status = "open"')
    })

    it("creates membership checkouts from server-owned snapshots through the membership checkout workflow", async () => {
        const membership: Product = {
            id: "product:community_membership_v1",
            type: "membership",
            status: "active",
            key: "community-membership",
            version: 1,
            name: "Community membership",
            price: 500,
            billing: { mode: "subscription", interval: "month" },
            fulfillment: { tier: "subscriptionTier:basic" },
            createdAt: "2026-12-06T00:00:00.000Z",
        }
        const checkout = makeCheckout("checkout:membership", "subscription", [{
            name: membership.name,
            price: membership.price,
            quantity: 1,
            product: membership.id as NonNullable<ProviderCheckout["items"][number]["product"]>,
            type: membership.type,
            fulfillment: membership.fulfillment,
            status: "pending",
            subscription: { interval: "month" },
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryAll: () => [membership],
            execute: () => [],
        })
        let capturedCheckout: ProviderCheckout | undefined
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment(receivedCheckout) {
                capturedCheckout = receivedCheckout
                return { id: "session-membership", url: "https://checkout.example.test/membership" }
            },
            async getPaymentSession() {
                return { mode: "subscription", status: "open", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_membership", type: "checkout.session.completed" } }
            },
        }

        allowMembershipPurchases()
        await expect(makePaymentService(provider).createMembershipCheckout("user:membership-test", membership.id))
            .resolves.toEqual({ id: "session-membership", url: "https://checkout.example.test/membership" })

        expect(capturedCheckout).toBe(checkout)
        expect(databaseCalls).toHaveLength(3)
        expect(databaseCalls[0].sql).toContain("FROM product")
        expect(databaseCalls[0].parameters.productIds).toEqual([membership.id])
        expect(databaseCalls[1]).toMatchObject({
            transaction: true,
            parameters: {
                user: "user:membership-test",
                product: membership.id,
                currency: "cad",
            },
        })
        expect(databaseCalls[1].sql).toContain('mode = "subscription"')
        expect(databaseCalls[1].parameters.items).toMatchObject([{
            name: membership.name,
            price: membership.price,
            type: "membership",
            fulfillment: { tier: "subscriptionTier:basic" },
            subscription: { interval: "month" },
        }])
        expect(databaseCalls[2].sql).toContain('status = "open"')
    })

    it("resumes an open Checkout session", async () => {
        const checkout = {
            ...makeCheckout("checkout:open", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_open" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                createSessionCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getPaymentSession() {
                return {
                    mode: "payment",
                    status: "open",
                    paid: false,
                    url: "https://checkout.example.test/resume",
                }
            },
            async confirmPayment() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }

        await expect(makePaymentService(provider).resumeCheckoutForUser(
            "user:checkout-test",
            checkout.id,
            "payment",
        )).resolves.toEqual({
            status: "redirect",
            mode: "payment",
            url: "https://checkout.example.test/resume",
        })
        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].parameters).toMatchObject({
            user: "user:checkout-test",
            checkoutId: checkout.id,
        })
        expect(databaseCalls[0].parameters).not.toHaveProperty("provider")
    })

    it("expires an owned open Checkout and waits for the signed expiry event", async () => {
        const checkout = {
            ...makeCheckout("checkout:cancel-open", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_cancel_open" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        const provider = makeStripeProvider()
        const expireCheckoutSession = vi.spyOn(provider, "expireCheckoutSession").mockResolvedValue("expired")

        await expect(makePaymentService(provider).expireCheckoutForUser("user:checkout-test", checkout.id))
            .resolves.toEqual({ status: "awaiting_provider_event" })

        expect(expireCheckoutSession).toHaveBeenCalledWith(checkout)
        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].parameters).toMatchObject({
            user: "user:checkout-test",
            checkoutId: checkout.id,
        })
    })

    it("does not expire a non-open Checkout", async () => {
        const checkout = {
            ...makeCheckout("checkout:cancel-complete", "subscription", [{
                name: "Basic membership",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" as const },
            }]),
            status: "complete" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        const provider = makeStripeProvider()
        const expireCheckoutSession = vi.spyOn(provider, "expireCheckoutSession")

        await expect(makePaymentService(provider).expireCheckoutForUser("user:checkout-test", checkout.id))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(expireCheckoutSession).not.toHaveBeenCalled()
        expect(databaseCalls).toHaveLength(1)
    })

    it("does not report success when the provider expiration outcome is uncertain", async () => {
        const checkout = {
            ...makeCheckout("checkout:cancel-uncertain", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_cancel_uncertain" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        const provider = makeStripeProvider()
        const providerError = new Error("Provider response was lost.")
        const expireCheckoutSession = vi.spyOn(provider, "expireCheckoutSession").mockRejectedValue(providerError)

        await expect(makePaymentService(provider).expireCheckoutForUser("user:checkout-test", checkout.id))
            .rejects.toBe(providerError)

        expect(expireCheckoutSession).toHaveBeenCalledOnce()
        expect(databaseCalls).toHaveLength(1)
    })

    it("marks an expired provider session without retrying it", async () => {
        const checkout = {
            ...makeCheckout("checkout:expired", "subscription", [{
                name: "ClassicForum monthly subscription sandbox prototype",
                price: 100,
                quantity: 1,
                subscription: { interval: "month" as const },
            }]),
            provider: { sessionId: "cs_test_expired" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            execute: () => [],
        })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                createSessionCalled = true
                return { id: "cs_test_retry", url: "https://checkout.example.test/retry" }
            },
            async getPaymentSession() {
                return { mode: "subscription", status: "expired", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test", type: "checkout.session.expired" } }
            },
        }

        await expect(makePaymentService(provider).resumeCheckout(checkout)).resolves.toEqual({
            status: "expired",
            mode: "subscription",
        })
        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].sql).toContain('status = "expired"')
    })

    it("rechecks aggregate wallet capacity before preparing a token checkout retry", async () => {
        const items: ProviderCheckout["items"] = [
            {
                name: "2,048 tokens",
                price: 1000,
                quantity: 1,
                product: "product:token_package_2_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
                type: "tokens",
                fulfillment: { tokens: 2048 },
                status: "pending",
            },
            {
                name: "1,024 tokens",
                price: 500,
                quantity: 2,
                product: "product:token_package_1_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
                type: "tokens",
                fulfillment: { tokens: 1024 },
                status: "pending",
            },
        ]
        const expiredCheckout = {
            ...makeCheckout("checkout:expired-token", "payment", items, "usd"),
            status: "expired" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryValue: query => {
                if (query.sql.includes("$user.tokens + $tokens > $tokenBalanceLimit")) {
                    throw createError({ statusCode: 409, statusMessage: "These token packages would exceed your wallet capacity." })
                }
                return { tokens: 0 }
            },
        })

        await expect(ProductManager.prepareTokenRetryCheckout("user:checkout-test", expiredCheckout))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].sql).toContain("$user.tokens + $tokens > $tokenBalanceLimit")
        expect(databaseCalls[0].parameters.tokens).toBe(4096)
    })

    it("checks wallet capacity against the stored token snapshot before retry", async () => {
        const items: ProviderCheckout["items"] = [{
            name: "2,048 tokens",
            price: 1000,
            quantity: 1,
            product: "product:token_package_2_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
            type: "tokens",
            fulfillment: { tokens: 2048 },
            status: "pending",
        }]
        const expiredCheckout = {
            ...makeCheckout("checkout:expired-token", "payment", items, "usd"),
            status: "expired" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryValue: () => ({ tokens: 0 }) })

        await expect(ProductManager.prepareTokenRetryCheckout(
            "user:checkout-test",
            expiredCheckout,
        )).resolves.toMatchObject({
            userId: "user:checkout-test",
            items: [{ product: "product:token_package_2_v1", quantity: 1 }],
        })

        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].sql).toContain("$user.tokens + $tokens > $tokenBalanceLimit")
    })

    it.each(["expired", "failed"] as const)("retries a %s checkout from its stored item snapshot", async (status) => {
        const items = [{
            name: "ClassicForum monthly subscription sandbox prototype",
            price: 100,
            quantity: 1,
            product: "product:community_membership_v1",
            type: "membership",
            fulfillment: { tier: "community" },
            subscription: { interval: "month" as const },
        }]
        const checkout = {
            ...makeCheckout(`checkout:${status}`, "subscription", items),
            provider: { sessionId: status === "expired" ? "cs_test_expired" : undefined },
            status,
        }
        const retriedCheckout = makeCheckout("checkout:retry", "subscription", items)
        const databaseCalls = stubDatabaseQuery({
            queryOne: query => query.sql.includes("RETURN CREATE checkout") ? retriedCheckout : checkout,
            queryOptional: () => undefined,
            execute: () => [],
        })
        let createdCheckout: ProviderCheckout | undefined
        let providerReadSession = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment(receivedCheckout) {
                createdCheckout = receivedCheckout
                return { id: "cs_test_retry", url: "https://checkout.example.test/retry" }
            },
            async getPaymentSession() {
                providerReadSession = true
                return { mode: "subscription", status: "expired", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test", type: "checkout.session.expired" } }
            },
        }

        await expect(makePaymentService(provider).retryCheckout(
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
        expect(databaseCalls[0].sql).not.toContain("array::any(items")
        expect(databaseCalls[1].parameters).toMatchObject({
            user: "user:checkout-test",
            product: "product:community_membership_v1",
            currency: "cad",
        })
        expect(databaseCalls[1].parameters.items[0].product).toEqual(new RecordId("product", "community_membership_v1"))
        expect(databaseCalls[1].sql).toContain('mode = "subscription"')
        expect(databaseCalls[1].sql).toContain('reservation = "membership"')
        expect(databaseCalls[1].transaction).toBe(true)
        expect(databaseCalls[2].sql).toContain('status = "open"')
    })

    it.each([
        {
            mode: "payment" as const,
            items: [{
                name: "Recurring item in payment checkout",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" as const },
            }],
        },
        {
            mode: "subscription" as const,
            items: [{
                name: "Item without a subscription interval",
                price: 500,
                quantity: 1,
                product: "product:community_membership_v1",
                type: "membership",
                fulfillment: { tier: "community" },
            }],
        },
    ])("preserves the stored item snapshot for $mode checkout retries", async ({ mode, items }) => {
        const checkout = {
            ...makeCheckout(`checkout:retry-${mode}-shape`, mode, items),
            status: "expired" as const,
        }
        const retriedCheckout = makeCheckout(`checkout:retry-created-${mode}-shape`, mode, items)
        const databaseCalls = stubDatabaseQuery({
            queryOne: query => query.sql.includes("RETURN CREATE checkout") ? retriedCheckout : checkout,
            queryOptional: () => undefined,
            execute: () => [],
        })
        let createdCheckout: ProviderCheckout | undefined
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment(receivedCheckout) {
                createdCheckout = receivedCheckout
                return { id: "cs_test_retry_shape", url: "https://checkout.example.test/retry" }
            },
            async getPaymentSession() {
                return { mode, status: "expired", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test_retry_shape", type: "checkout.session.expired" } }
            },
        }

        await expect(makePaymentService(provider).retryCheckout("user:checkout-test", checkout.id))
            .resolves.toMatchObject({ status: "redirect", mode })
        expect(createdCheckout).toMatchObject({ mode, items })
        const creationCall = databaseCalls.find(query => query.sql.includes("RETURN CREATE checkout"))
        expect(creationCall?.parameters.items).toMatchObject(mode === "subscription"
            ? [{ product: new RecordId("product", "community_membership_v1") }]
            : items)
    })

    it("retries a token checkout through its domain workflow", async () => {
        const items: ProviderCheckout["items"] = [{
            name: "1,024 tokens",
            price: 500,
            quantity: 1,
            product: "product:token_package_1_v1",
            type: "tokens",
            fulfillment: { tokens: 1024 },
            status: "pending",
        }]
        const checkout = {
            ...makeCheckout("checkout:retry-token", "payment", items, "usd"),
            status: "expired" as const,
        }
        const retriedCheckout = makeCheckout("checkout:retry-token-created", "payment", items, "usd")
        const databaseCalls = stubDatabaseQuery({
            queryOne: query => query.sql.includes("RETURN CREATE checkout") ? retriedCheckout : checkout,
            queryValue: () => ({ tokens: 0 }),
            execute: () => [],
        })
        let createdCheckout: ProviderCheckout | undefined
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment(receivedCheckout) {
                createdCheckout = receivedCheckout
                return { id: "cs_test_retry_token", url: "https://checkout.example.test/retry" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "expired", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test_retry_token", type: "checkout.session.expired" } }
            },
        }

        await expect(makePaymentService(provider).retryCheckout(
            "user:checkout-test",
            checkout.id,
            "payment",
        )).resolves.toEqual({
            status: "redirect",
            mode: "payment",
            url: "https://checkout.example.test/retry",
        })

        expect(createdCheckout).toMatchObject({ mode: "payment", items, currency: "usd" })
        expect(databaseCalls).toHaveLength(4)
        expect(databaseCalls[1].sql).toContain("$user.tokens + $tokens > $tokenBalanceLimit")
        expect(databaseCalls[1].parameters.tokens).toBe(1024)
        expect(databaseCalls.find(query => query.sql.includes("RETURN CREATE checkout"))?.parameters.currency).toBe("usd")
    })

    it("rejects retrying a payment checkout with a non-token snapshot", async () => {
        const checkout = {
            ...makeCheckout("checkout:retry-invalid-payment", "payment", [{
                name: "Unsupported item",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" as const },
            }]),
            status: "expired" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                createSessionCalled = true
                return { id: "cs_test_retry_invalid", url: "https://checkout.example.test/retry" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "expired", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test_retry_invalid", type: "checkout.session.expired" } }
            },
        }

        await expect(makePaymentService(provider).retryCheckout("user:checkout-test", checkout.id, "payment"))
            .rejects.toMatchObject({ statusCode: 404 })

        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
    })

    it("keeps the token retry operation from targeting a subscription checkout", async () => {
        const checkout = {
            ...makeCheckout("checkout:retry-membership-only", "subscription", [{
                name: "Membership",
                price: 500,
                quantity: 1,
                product: "product:community_membership_v1",
                type: "membership",
                fulfillment: { tier: "community" },
                subscription: { interval: "month" as const },
            }]),
            status: "expired" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                throw new Error("A mismatched checkout must not create a provider session.")
            },
            async getPaymentSession() {
                return { mode: "subscription", status: "expired", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test_retry_membership", type: "checkout.session.expired" } }
            },
        }

        await expect(makePaymentService(provider).retryCheckout(
            "user:checkout-test",
            checkout.id,
            "payment",
        )).rejects.toMatchObject({ statusCode: 404 })
        expect(databaseCalls).toHaveLength(1)
    })

    it("does not create another Checkout session when the existing session is complete", async () => {
        const checkout = {
            ...makeCheckout("checkout:complete", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_complete" },
            status: "open" as const,
        }
        stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                createSessionCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "complete", paid: true }
            },
            async confirmPayment() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }

        await expect(makePaymentService(provider).resumeCheckout(checkout)).resolves.toEqual({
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
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_complete" },
            status: "complete" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let providerCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                providerCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getPaymentSession() {
                providerCalled = true
                return { mode: "payment", status: "complete", paid: true }
            },
            async confirmPayment() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }
        const payments = makePaymentService(provider)

        await expect(payments.resumeCheckout(checkout))
            .rejects.toMatchObject({ statusCode: 409 })
        await expect(payments.retryCheckout("user:checkout-test", checkout.id))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(providerCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
    })

    it("rejects retrying an open checkout", async () => {
        const checkout = {
            ...makeCheckout("checkout:open", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_open" },
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({ queryOne: () => checkout })
        let createSessionCalled = false
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                createSessionCalled = true
                return { id: "cs_test_new", url: "https://checkout.example.test/new" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                return { event: { id: "evt_test", type: "checkout.session.completed" } }
            },
        }

        await expect(makePaymentService(provider).retryCheckout("user:checkout-test", checkout.id))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(createSessionCalled).toBe(false)
        expect(databaseCalls).toHaveLength(1)
    })

    it("does not mark a checkout complete when its verified resource is unpaid", async () => {
        const checkout = {
            ...makeCheckout("checkout:payment", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            status: "open" as const,
        }
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryOptional: () => checkout,
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "complete", paid: false }
            },
            async confirmPayment() {
                return {
                    event: { id: "evt_unpaid", type: "v1.checkout.session.completed" },
                    related: { id: "session-1", type: "checkout.session" },
                    providerSessionId: "session-1",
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

        await makePaymentService(provider).confirmPayment(Buffer.from("{}"), "test-signature")

        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain("CREATE paymentEvent")
        expect(databaseCalls[1].sql).not.toContain("UPDATE $checkout")
    })

    it("persists verified webhook metadata and links matching checkout sessions", async () => {
        const checkout = makeCheckout("checkout:matching", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            price: 100,
            quantity: 1,
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryOptional: () => checkout,
            execute: () => [],
        })
        const rawBody = Buffer.from('{"id":"evt_test"}')
        let receivedBody: Uint8Array | undefined
        let receivedSignature: string | undefined
        const confirmation = {
            event: { id: "evt_test", type: "checkout.session.completed", time: "2026-12-06T14:00:00Z" },
            related: { id: "session-1", type: "checkout.session" },
            providerSessionId: "session-1",
            status: "complete" as const,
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
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment(body, signature) {
                receivedBody = body
                receivedSignature = signature
                return confirmation
            },
        }

        const webhook = await makePaymentService(provider).confirmPayment(rawBody, "test-signature")

        expect(receivedBody).toBe(rawBody)
        expect(receivedSignature).toBe("test-signature")
        expect(webhook).toEqual({
            duplicate: false,
            confirmation,
            checkout,
        })
        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].parameters).toMatchObject({
            checkout: "checkout:matching",
            event: { id: "evt_test", type: "checkout.session.completed", time: new Date("2026-12-06T14:00:00Z") },
            related: { id: "session-1", type: "checkout.session" },
            resource: confirmation.resource,
        })
        expect(databaseCalls[1].parameters).not.toHaveProperty("provider")
        expect(databaseCalls[1].sql).not.toContain("provider =")
        expect(databaseCalls[1].sql).toContain('status = "complete"')
        expect(databaseCalls[1].sql).not.toContain("provider.subscriptionId")
        expect(databaseCalls[1].transaction).toBe(true)
    })

    it("orchestrates completed payment webhook processing in order", async () => {
        onTestFinished(() => vi.restoreAllMocks())
        const checkout = {
            ...makeCheckout("checkout:webhook", "payment", []),
            status: "complete" as const,
        }
        const confirmation = {
            event: { id: "evt_webhook", type: "v1.checkout.session.completed" },
            status: "complete" as const,
            resource: {
                type: "checkout_session" as const,
                id: "cs_webhook",
                mode: "payment" as const,
                status: "complete" as const,
                paid: true,
                amountTotal: 0,
                currency: "cad",
            },
        }
        const receipt = { duplicate: true, confirmation, checkout }
        const order: string[] = []
        const rawBody = Buffer.from("webhook-body")
        const confirmPayment = vi.spyOn(PaymentService.prototype, "confirmPayment").mockResolvedValue(receipt)

        vi.spyOn(PaymentService.prototype, "processSubscriptionConfirmation").mockImplementation(async () => {
            order.push("subscription")
        })
        vi.spyOn(PaymentService.prototype, "processRefundConfirmation").mockImplementation(async () => {
            order.push("refund")
            return false
        })
        vi.spyOn(PaymentService.prototype, "processProviderConfirmation").mockImplementation(async () => {
            order.push("provider-adjustment")
        })
        vi.spyOn(PaymentService.prototype, "reconcileProviderCheckout").mockImplementation(async () => {
            order.push("checkout-reconciliation")
        })
        const fulfillCheckout = vi.spyOn(ProductManager, "fulfillTokenCheckout").mockImplementation(async () => {
            order.push("token-fulfillment")
        })

        await expect(makePaymentService().processWebhook(rawBody, "test-signature"))
            .resolves.toEqual(receipt)

        expect(confirmPayment).toHaveBeenCalledWith(rawBody, "test-signature")
        expect(order).toEqual([
            "subscription",
            "refund",
            "provider-adjustment",
            "checkout-reconciliation",
            "token-fulfillment",
        ])
        expect(fulfillCheckout).toHaveBeenCalledWith(checkout)
    })

    it("processes invoice reconciliation after verified event handling", async () => {
        onTestFinished(() => vi.restoreAllMocks())
        const confirmation = {
            event: { id: "evt_invoice_webhook", type: "v1.invoice.paid" },
            resource: {
                type: "invoice" as const,
                id: "in_webhook",
                status: "paid" as const,
                amount: 500,
                currency: "cad",
                subscriptionId: "sub_webhook",
                periodStart: new Date("2026-12-01T00:00:00Z"),
                periodEnd: new Date("2027-01-01T00:00:00Z"),
            },
        }
        const receipt = { duplicate: false, confirmation, checkout: undefined }
        const order: string[] = []

        vi.spyOn(PaymentService.prototype, "confirmPayment").mockResolvedValue(receipt)
        vi.spyOn(PaymentService.prototype, "processSubscriptionConfirmation").mockImplementation(async () => {
            order.push("subscription")
            return { invoiceId: "subscriptionInvoice:invoice_webhook" }
        })
        vi.spyOn(PaymentEventManager.prototype, "linkEventRecords").mockImplementation(async (eventId, links) => {
            expect(eventId).toBe("evt_invoice_webhook")
            expect(links).toEqual({ invoiceId: "subscriptionInvoice:invoice_webhook" })
            order.push("event-link")
        })
        vi.spyOn(PaymentService.prototype, "processRefundConfirmation").mockImplementation(async () => {
            order.push("refund")
            return false
        })
        vi.spyOn(PaymentService.prototype, "processProviderConfirmation").mockImplementation(async () => {
            order.push("provider-adjustment")
        })
        vi.spyOn(PaymentService.prototype, "reconcileProviderInvoice").mockImplementation(async () => {
            order.push("invoice-reconciliation")
        })

        await makePaymentService().processWebhook(Buffer.from("webhook-body"), "test-signature")

        expect(order).toEqual([
            "subscription",
            "event-link",
            "refund",
            "provider-adjustment",
            "invoice-reconciliation",
        ])
    })

    it("skips provider-adjustment processing when a refund operation handled the event", async () => {
        onTestFinished(() => vi.restoreAllMocks())
        const receipt = {
            duplicate: false,
            confirmation: {
                event: { id: "evt_refund_webhook", type: "v1.refund.updated" },
                resource: {
                    type: "payment_adjustment" as const,
                    kind: "refund" as const,
                    id: "re_webhook",
                    operationId: "paymentAdjustment:refund_webhook",
                    status: "succeeded" as const,
                    amount: 500,
                    currency: "cad",
                },
            },
            checkout: undefined,
        }
        const order: string[] = []

        vi.spyOn(PaymentService.prototype, "confirmPayment").mockResolvedValue(receipt)
        vi.spyOn(PaymentService.prototype, "processSubscriptionConfirmation").mockImplementation(async () => {
            order.push("subscription")
        })
        vi.spyOn(PaymentService.prototype, "processRefundConfirmation").mockImplementation(async () => {
            order.push("refund")
            return true
        })
        const processProviderConfirmation = vi.spyOn(PaymentService.prototype, "processProviderConfirmation")

        await makePaymentService().processWebhook(Buffer.from("webhook-body"), "test-signature")

        expect(order).toEqual(["subscription", "refund"])
        expect(processProviderConfirmation).not.toHaveBeenCalled()
    })

    it("keeps product-specific fulfillment out of generic payment confirmation", async () => {
        const checkout = makeCheckout("checkout:token-fulfillment", "payment", [{
            name: "1,024 tokens",
            price: 500,
            quantity: 1,
            product: "product:token_package_1_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
            type: "tokens",
            fulfillment: { tokens: 1024 },
            status: "pending",
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryOptional: () => checkout,
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                return { id: "session-token-fulfillment", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                return {
                    event: { id: "evt_token_fulfillment", type: "v1.checkout.session.completed" },
                    providerSessionId: "session-token-fulfillment",
                    status: "complete",
                    resource: {
                        type: "checkout_session",
                        id: "session-token-fulfillment",
                        mode: "payment",
                        status: "complete",
                        paid: true,
                        amountTotal: 500,
                        currency: "cad",
                    },
                }
            },
        }

        await makePaymentService(provider).confirmPayment(Buffer.from("{}"), "test-signature")

        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].transaction).toBe(true)
        expect(databaseCalls[1].sql).toContain('status = "complete"')
        expect(databaseCalls[1].sql).not.toContain("tokens += $tokens")
    })

    it("marks a matching checkout expired from a verified expired resource", async () => {
        const checkout = makeCheckout("checkout:expired", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            price: 100,
            quantity: 1,
        }])
        const databaseCalls = stubDatabaseQuery({
            queryOne: () => checkout,
            queryOptional: () => checkout,
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "expired", paid: false }
            },
            async confirmPayment() {
                return {
                    event: { id: "evt_expired", type: "v1.checkout.session.expired" },
                    related: { id: "session-1", type: "checkout.session" },
                    providerSessionId: "session-1",
                    status: "expired",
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

        await makePaymentService(provider).confirmPayment(Buffer.from("{}"), "test-signature")

        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain('status = "expired"')
        expect(databaseCalls[1].transaction).toBe(true)
    })

    it("persists verified webhook events when no local checkout matches", async () => {
        const databaseCalls = stubDatabaseQuery({
            queryOptional: () => undefined,
            execute: () => [],
        })
        const provider: PaymentProvider = {
            id: "test-provider",
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                return {
                    event: { id: "evt_unmatched", type: "checkout.session.completed" },
                    related: { id: "session_without_checkout", type: "checkout.session" },
                    providerSessionId: "session_without_checkout",
                }
            },
        }

        const receipt = await makePaymentService(provider).confirmPayment(Buffer.from("{}"), "test-signature")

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
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                return {
                    event: { id: "evt_invoice", type: "v1.invoice.paid" },
                    action: { type: "invoice.updated" },
                    related: { id: "in_test_invoice", type: "invoice" },
                    resource: {
                        type: "invoice",
                        id: "in_test_invoice",
                        status: "paid",
                        amount: 500,
                        currency: "cad",
                        periodStart: new Date("2026-01-01T00:00:00.000Z"),
                        periodEnd: new Date("2026-02-01T00:00:00.000Z"),
                    },
                }
            },
        }

        const receipt = await makePaymentService(provider).confirmPayment(Buffer.from("{}"), "test-signature")

        expect(receipt.checkout).toBeUndefined()
        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].sql).toContain("CREATE paymentEvent")
        expect(databaseCalls[0].sql).toContain("checkout = $checkout")
        expect(databaseCalls[0].parameters).toHaveProperty("checkout", undefined)
        expect(databaseCalls[0].parameters.event).toMatchObject({
            id: "evt_invoice",
            type: "v1.invoice.paid",
        })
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
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                return event
            },
        }

        const receipt = await makePaymentService(provider).confirmPayment(Buffer.from("{}"), "test-signature")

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
            async startPayment() {
                return { id: "session-1", url: "https://checkout.example.test/session" }
            },
            async getPaymentSession() {
                return { mode: "payment", status: "open", paid: false }
            },
            async confirmPayment() {
                const event = events.shift()
                if (!event) throw new Error("No test webhook event remains.")
                return event
            },
        }
        const payments = makePaymentService(provider)

        const newer = await payments.confirmPayment(Buffer.from("newer"), "signature")
        const older = await payments.confirmPayment(Buffer.from("older"), "signature")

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
        listCheckoutSessions.mockReset()
        expireSession.mockReset()
        retrieveInvoice.mockReset()
        retrieveCharge.mockReset()
        listCharges.mockReset()
        listInvoicePayments.mockReset()
        createRefund.mockReset()
        listRefunds.mockReset()
        listRefunds.mockResolvedValue({ data: [], has_more: false })
        retrieveRefund.mockReset()
        updateSubscription.mockReset()
        cancelProviderSubscription.mockReset()
        parseEventNotification.mockReset()
        stripeConstructor.mockClear()
    })

    it.each(["", "sk_live_example", "rk_live_example", "invalid"])("rejects non-test credentials: %s", (secretKey) => {
        expect(() => makeStripeProvider({ secretKey })).toThrow("test-mode secret key")
        expect(createSession).not.toHaveBeenCalled()
    })

    it("uses the provider idempotency window to determine whether an operation can be retried", () => {
        const provider = makeStripeProvider()
        const recent = new Date(Date.now() - 23 * 60 * 60 * 1_000).toISOString()
        const expired = new Date(Date.now() - 25 * 60 * 60 * 1_000).toISOString()

        expect(provider.canRetryPaymentOperation(recent)).toBe(true)
        expect(provider.canRetryPaymentOperation(expired)).toBe(false)
        expect(provider.canRetryPaymentOperation("invalid")).toBe(false)
    })

    it("maps the provider contract to a card Checkout Session", async () => {
        createSession.mockResolvedValue({
            id: "cs_test_payment",
            url: "https://checkout.stripe.test/session",
        })
        const provider = makeStripeProvider({ publicBaseUrl: "https://forum.example.test/" })

        const result = await provider.startPayment(makeCheckout("checkout:payment", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            price: 100,
            quantity: 1,
        }], "usd"))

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
            client_reference_id: "checkout:payment",
            line_items: [{
                price_data: {
                    currency: "usd",
                    product_data: { name: "ClassicForum payment sandbox prototype" },
                    unit_amount: 100,
                },
                quantity: 1,
            }],
            subscription_data: undefined,
            success_url: "https://forum.example.test/store?checkout=success&mode=payment&session_id={CHECKOUT_SESSION_ID}",
            cancel_url: "https://forum.example.test/store?checkout=cancelled&mode=payment",
        }, { idempotencyKey: "checkout:payment" })
    })

    it("returns product checkouts to store purchase history", async () => {
        createSession.mockResolvedValue({
            id: "cs_test_store",
            url: "https://checkout.stripe.test/store",
        })
        const provider = makeStripeProvider({ publicBaseUrl: "https://forum.example.test" })

        await provider.startPayment(makeCheckout("checkout:store", "payment", [{
            name: "1,024 tokens",
            price: 500,
            quantity: 1,
            product: "product:token_package_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
            status: "pending",
        }]))

        expect(createSession).toHaveBeenCalledWith(
            expect.objectContaining({
                success_url: "https://forum.example.test/store/purchases?checkout=success&mode=payment&session_id={CHECKOUT_SESSION_ID}",
                cancel_url: "https://forum.example.test/store/purchases?checkout=cancelled&mode=payment",
            }),
            { idempotencyKey: "checkout:store" },
        )
    })

    it("expires a correlated open Checkout Session without changing local state", async () => {
        const checkout = {
            ...makeCheckout("checkout:expire-session", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_expire_session" },
            status: "open" as const,
        }
        const session = {
            id: "cs_test_expire_session",
            client_reference_id: checkout.id,
            mode: "payment",
            status: "open",
            payment_status: "unpaid",
            amount_total: 100,
            currency: "cad",
            livemode: false,
            subscription: null,
        }
        retrieveSession.mockResolvedValue(session)
        expireSession.mockResolvedValue({ ...session, status: "expired" })

        await expect(makeStripeProvider().expireCheckoutSession(checkout)).resolves.toBe("expired")

        expect(retrieveSession).toHaveBeenCalledWith("cs_test_expire_session")
        expect(expireSession).toHaveBeenCalledWith("cs_test_expire_session")
    })

    it.each([
        ["expired", "expired"],
        ["complete", "complete"],
    ] as const)("does not call Stripe's expire endpoint for a %s Session", async (status, expected) => {
        const checkout = {
            ...makeCheckout("checkout:expire-terminal", "subscription", [{
                name: "Basic membership",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" as const },
            }]),
            provider: { sessionId: "cs_test_expire_terminal" },
            status: "open" as const,
        }
        retrieveSession.mockResolvedValue({
            id: "cs_test_expire_terminal",
            client_reference_id: checkout.id,
            mode: "subscription",
            status,
            payment_status: status === "complete" ? "paid" : "unpaid",
            amount_total: 500,
            currency: "cad",
            livemode: false,
            subscription: status === "complete" ? "sub_test_expire_terminal" : null,
        })

        await expect(makeStripeProvider().expireCheckoutSession(checkout)).resolves.toBe(expected)

        expect(expireSession).not.toHaveBeenCalled()
    })

    it("rejects a Checkout Session that does not match the stored Checkout before expiring it", async () => {
        const checkout = {
            ...makeCheckout("checkout:expire-mismatch", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_expire_mismatch" },
            status: "open" as const,
        }
        retrieveSession.mockResolvedValue({
            id: "cs_test_other_session",
            client_reference_id: "checkout:other",
            mode: "payment",
            status: "open",
            payment_status: "unpaid",
            amount_total: 100,
            currency: "cad",
            livemode: false,
            subscription: null,
        })

        await expect(makeStripeProvider().expireCheckoutSession(checkout))
            .rejects.toMatchObject({ statusCode: 502 })

        expect(expireSession).not.toHaveBeenCalled()
    })

    it.each([
        ["still open", { status: "open", payment_status: "unpaid" }],
        ["completed and paid", { status: "complete", payment_status: "paid" }],
    ])("rejects a provider expiration response that is %s", async (_result, changes) => {
        const checkout = {
            ...makeCheckout("checkout:expire-race", "payment", [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
            }]),
            provider: { sessionId: "cs_test_expire_race" },
            status: "open" as const,
        }
        const session = {
            id: "cs_test_expire_race",
            client_reference_id: checkout.id,
            mode: "payment",
            status: "open",
            payment_status: "unpaid",
            amount_total: 100,
            currency: "cad",
            livemode: false,
            subscription: null,
        }
        retrieveSession.mockResolvedValue(session)
        expireSession.mockResolvedValue({ ...session, ...changes })

        await expect(makeStripeProvider().expireCheckoutSession(checkout))
            .rejects.toMatchObject({
                statusCode: 502,
                statusMessage: "Stripe did not return a matching expired Checkout Session.",
            })

        expect(expireSession).toHaveBeenCalledWith("cs_test_expire_race")
    })

    it("maps recurring cart items to a monthly Subscription Checkout Session", async () => {
        createSession.mockResolvedValue({
            id: "cs_test_subscription",
            url: "https://checkout.stripe.test/subscription",
        })
        const provider = makeStripeProvider({ publicBaseUrl: "https://forum.example.test/" })

        const result = await provider.startPayment(makeCheckout("checkout:subscription", "subscription", [{
            name: "ClassicForum monthly subscription sandbox prototype",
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
            client_reference_id: "checkout:subscription",
            line_items: [{
                price_data: {
                    currency: "cad",
                    product_data: { name: "ClassicForum monthly subscription sandbox prototype" },
                    unit_amount: 100,
                    recurring: { interval: "month" },
                },
                quantity: 1,
            }],
            subscription_data: { metadata: { checkout_id: "checkout:subscription" } },
            success_url: "https://forum.example.test/store?checkout=success&mode=subscription&session_id={CHECKOUT_SESSION_ID}",
            cancel_url: "https://forum.example.test/store?checkout=cancelled&mode=subscription",
        }, { idempotencyKey: "checkout:subscription" })
    })

    it("requires a public base URL before creating a Checkout Session", async () => {
        const provider = makeStripeProvider()

        await expect(provider.startPayment(makeCheckout("checkout:missing-base-url", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            price: 100,
            quantity: 1,
        }]))).rejects.toThrow("public base URL")
        expect(createSession).not.toHaveBeenCalled()
    })

    it("rejects a Checkout Session without a hosted URL", async () => {
        createSession.mockResolvedValue({ id: "cs_test_payment", url: null })
        const provider = makeStripeProvider({ publicBaseUrl: "https://forum.example.test" })

        await expect(provider.startPayment(makeCheckout("checkout:missing-url", "payment", [{
            name: "ClassicForum payment sandbox prototype",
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
        const provider = makeStripeProvider()

        await expect(provider.getPaymentSession("cs_test_payment")).resolves.toEqual({
            mode: "payment",
            status: "complete",
            paid: true,
        })
        expect(retrieveSession).toHaveBeenCalledWith("cs_test_payment")
    })

    it("returns a minimized Checkout snapshot with provider correlation for diagnostics", async () => {
        retrieveSession.mockResolvedValue({
            id: "cs_test_diagnostic",
            mode: "subscription",
            status: "complete",
            payment_status: "paid",
            livemode: false,
            amount_total: 500,
            currency: "cad",
            client_reference_id: "checkout:diagnostic",
            subscription: { id: "sub_test_diagnostic" },
        })
        const provider = makeStripeProvider()
        const checkout = {
            ...makeCheckout("checkout:diagnostic", "subscription", [{
                name: "Community membership",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" },
            }]),
            provider: { sessionId: "cs_test_diagnostic", subscriptionId: "sub_test_diagnostic" },
        }

        await expect(provider.inspectCheckoutSession(checkout)).resolves.toEqual({
            id: "cs_test_diagnostic",
            mode: "subscription",
            status: "complete",
            paid: true,
            amountTotal: 500,
            currency: "cad",
            checkoutId: "checkout:diagnostic",
            subscriptionId: "sub_test_diagnostic",
            matchesCheckout: true,
        })
    })

    it.each([
        ["session ID", { id: "cs_test_other" }],
        ["Checkout ID", { client_reference_id: "checkout:other" }],
        ["mode", { mode: "payment" }],
        ["amount", { amount_total: 501 }],
        ["currency", { currency: "usd" }],
        ["subscription ID", { subscription: { id: "sub_test_other" } }],
        ["missing subscription", { subscription: null }],
    ])("reports a Stripe %s mismatch in the provider adapter", async (_field, sessionChanges) => {
        const checkout = {
            ...makeCheckout("checkout:diagnostic", "subscription", [{
                name: "Community membership",
                price: 500,
                quantity: 1,
                subscription: { interval: "month" },
            }]),
            provider: { sessionId: "cs_test_diagnostic", subscriptionId: "sub_test_diagnostic" },
        }
        retrieveSession.mockResolvedValue({
            id: "cs_test_diagnostic",
            mode: "subscription",
            status: "complete",
            payment_status: "paid",
            livemode: false,
            amount_total: 500,
            currency: "cad",
            client_reference_id: checkout.id,
            subscription: { id: "sub_test_diagnostic" },
            ...sessionChanges,
        })
        const provider = makeStripeProvider()

        await expect(provider.inspectCheckoutSession(checkout)).resolves.toMatchObject({ matchesCheckout: false })
    })

    it("returns the hosted URL for an open Checkout session", async () => {
        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "open",
            payment_status: "unpaid",
            livemode: false,
            url: "https://checkout.stripe.test/resume",
        })
        const provider = makeStripeProvider()

        await expect(provider.getPaymentSession("cs_test_open")).resolves.toEqual({
            mode: "payment",
            status: "open",
            paid: false,
            url: "https://checkout.stripe.test/resume",
        })
    })

    it("does not confirm unpaid or live-mode sessions", async () => {
        const provider = makeStripeProvider()
        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "complete",
            payment_status: "unpaid",
            livemode: false,
        })
        await expect(provider.getPaymentSession("cs_test_unpaid")).resolves.toMatchObject({ paid: false })

        retrieveSession.mockResolvedValue({
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            livemode: true,
        })
        await expect(provider.getPaymentSession("cs_live_payment")).rejects.toMatchObject({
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
        const provider = makeStripeProvider()

        await expect(provider.getPaymentSession("cs_test_invalid")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned invalid Checkout Session data.",
        })
    })

    it("does not create Checkout without a webhook secret", async () => {
        const provider = makeStripeProvider({ webhookSecret: "", publicBaseUrl: "https://forum.example.test" })

        await expect(provider.startPayment(makeCheckout("checkout:missing-webhook-secret", "payment", [{
            name: "ClassicForum payment sandbox prototype",
            price: 100,
            quantity: 1,
        }]))).rejects.toMatchObject({
            statusCode: 503,
            statusMessage: "Configure the Stripe webhook signing secret before enabling Checkout.",
        })
        expect(createSession).not.toHaveBeenCalled()
    })

    it("requires a webhook secret to verify webhook events", async () => {
        const provider = makeStripeProvider({ webhookSecret: "" })

        await expect(provider.confirmPayment(Buffer.from("{}"), "test-signature")).rejects.toMatchObject({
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
        const provider = makeStripeProvider()
        const rawBody = Buffer.from('{"id":"evt_test_webhook","object":"v2.core.event","type":"v1.checkout.session.completed","created":"2026-12-06T12:00:00.000Z","livemode":false,"related_object":{"id":"cs_test_session","type":"checkout.session","url":"/v1/checkout/sessions/cs_test_session"}}')

        await expect(provider.confirmPayment(rawBody, "test-signature")).resolves.toEqual({
            event: {
                id: "evt_test_webhook",
                type: "v1.checkout.session.completed",
                time: "2026-12-06T12:00:00.000Z",
            },
            related: {
                id: "cs_test_session",
                type: "checkout.session",
            },
            providerSessionId: "cs_test_session",
            status: "complete",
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

    it("normalizes a verified full refund and correlates it to its membership invoice", async () => {
        retrieveCharge.mockResolvedValue({
            id: "ch_test_refund",
            object: "charge",
            livemode: false,
            amount: 1000,
            amount_refunded: 1000,
            currency: "cad",
            payment_intent: "pi_test_refund",
            paid: true,
        })

        listInvoicePayments.mockResolvedValue({
            data: [{ id: "inpay_test_refund", livemode: false, invoice: "in_test_refund" }],
        })
        parseEventNotification.mockReturnValue({
            id: "evt_refund_created",
            type: "v1.refund.created",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: "re_test_refund",
                type: "refund",
                url: "/v1/refunds/re_test_refund",
            },
            fetchRelatedObject: vi.fn().mockResolvedValue({
                id: "re_test_refund",
                object: "refund",
                livemode: false,
                amount: 1000,
                currency: "cad",
                status: "succeeded",
                charge: "ch_test_refund",
                payment_intent: "pi_test_refund",
                reason: "requested_by_customer",
            }),
        })
        const provider = makeStripeProvider()

        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation).toMatchObject({
            action: { type: "payment.adjustment" },
            resource: {
                type: "payment_adjustment",
                kind: "refund",
                id: "re_test_refund",
                status: "succeeded",
                amount: 1000,
                currency: "cad",
                invoiceId: "in_test_refund",
                chargeAmount: 1000,
                refundedAmount: 1000,
                fullRefund: true,
                reason: "requested_by_customer",
            },
        })
        expect(retrieveCharge).toHaveBeenCalledWith("ch_test_refund")
        expect(listInvoicePayments).toHaveBeenCalledWith({
            payment: { type: "payment_intent", payment_intent: "pi_test_refund" },
            limit: 1,
        })
        expect(listCheckoutSessions).not.toHaveBeenCalled()
    })

    it.each([
        ["failed", "charge_for_pending_refund_disputed", "failed"],
        ["canceled", null, "canceled"],
    ] as const)("preserves the Stripe %s Refund outcome when normalizing an event", async (providerStatus, failureReason, localStatus) => {
        retrieveCharge.mockResolvedValue({
            id: "ch_test_disputed_refund",
            object: "charge",
            livemode: false,
            amount: 500,
            amount_refunded: 0,
            currency: "cad",
            payment_intent: "pi_test_disputed_refund",
            paid: true,
        })
        listInvoicePayments.mockResolvedValue({ data: [] })
        listCheckoutSessions.mockResolvedValue({
            data: [{
                id: "cs_test_disputed_refund",
                livemode: false,
                status: "complete",
                payment_status: "paid",
            }],
        })
        parseEventNotification.mockReturnValue({
            id: "evt_refund_failed",
            type: "v1.refund.updated",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: "re_test_disputed_refund",
                type: "refund",
                url: "/v1/refunds/re_test_disputed_refund",
            },
            fetchRelatedObject: vi.fn().mockResolvedValue({
                id: "re_test_disputed_refund",
                object: "refund",
                livemode: false,
                amount: 500,
                currency: "cad",
                status: providerStatus,
                failure_reason: failureReason,
                charge: "ch_test_disputed_refund",
                payment_intent: "pi_test_disputed_refund",
                metadata: { payment_adjustment_id: "paymentAdjustment:refund_checkout" },
            }),
        })

        const confirmation = await makeStripeProvider()
            .confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation.resource).toMatchObject({
            type: "payment_adjustment",
            kind: "refund",
            id: "re_test_disputed_refund",
            status: localStatus,
            failureReason: failureReason ?? undefined,
            operationId: "paymentAdjustment:refund_checkout",
        })
    })

    it("creates a full Checkout refund with a stable operation idempotency key", async () => {
        retrieveSession.mockResolvedValue({
            id: "cs_test_refund",
            livemode: false,
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            amount_total: 500,
            currency: "cad",
            payment_intent: "pi_test_refund_checkout",
        })
        listCharges.mockResolvedValue({
            data: [{
                id: "ch_test_refund_checkout",
                amount: 500,
                amount_refunded: 0,
                currency: "cad",
                payment_intent: "pi_test_refund_checkout",
                paid: true,
                livemode: false,
            }],
        })
        createRefund.mockResolvedValue({
            id: "re_test_refund_checkout",
            livemode: false,
            amount: 500,
            currency: "cad",
            status: "succeeded",
            payment_intent: "pi_test_refund_checkout",
            metadata: { payment_adjustment_id: "paymentAdjustment:refund_checkout" },
        })

        const result = await makeStripeProvider().refundPayment({
            operationId: "paymentAdjustment:refund_checkout",
            amount: 500,
            currency: "cad",
            providerSessionId: "cs_test_refund",
        })

        expect(result).toEqual({ providerResourceId: "re_test_refund_checkout", status: "succeeded" })
        expect(createRefund).toHaveBeenCalledWith({
            payment_intent: "pi_test_refund_checkout",
            metadata: { payment_adjustment_id: "paymentAdjustment:refund_checkout" },
        }, { idempotencyKey: "paymentAdjustment:refund_checkout:refund" })
    })

    it.each([
        ["failed", "charge_for_pending_refund_disputed", "failed"],
        ["canceled", null, "canceled"],
        ["pending", null, "pending"],
        ["requires_action", null, "pending"],
    ] as const)("maps a Stripe %s Refund to its local outcome", async (status, failureReason, localStatus) => {
        retrieveSession.mockResolvedValue({
            id: "cs_test_refund",
            livemode: false,
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            amount_total: 500,
            currency: "cad",
            payment_intent: "pi_test_refund_checkout",
        })
        listCharges.mockResolvedValue({
            data: [{
                id: "ch_test_refund_checkout",
                amount: 500,
                amount_refunded: 0,
                currency: "cad",
                payment_intent: "pi_test_refund_checkout",
                paid: true,
                livemode: false,
            }],
        })
        createRefund.mockResolvedValue({
            id: "re_test_refund_checkout",
            amount: 500,
            currency: "cad",
            status,
            failure_reason: failureReason,
            payment_intent: "pi_test_refund_checkout",
            metadata: { payment_adjustment_id: "paymentAdjustment:refund_checkout" },
        })

        const result = await makeStripeProvider().refundPayment({
            operationId: "paymentAdjustment:refund_checkout",
            amount: 500,
            currency: "cad",
            providerSessionId: "cs_test_refund",
        })

        expect(result).toMatchObject({
            providerResourceId: "re_test_refund_checkout",
            status: localStatus,
            failureReason: failureReason ?? undefined,
        })
    })

    it("reuses a Refund found by operation metadata after a lost creation response", async () => {
        retrieveSession.mockResolvedValue({
            id: "cs_test_refund",
            livemode: false,
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            amount_total: 500,
            currency: "cad",
            payment_intent: "pi_test_refund_checkout",
        })
        listRefunds.mockResolvedValue({
            data: [{
                id: "re_test_existing_refund",
                livemode: false,
                amount: 500,
                currency: "cad",
                status: "succeeded",
                payment_intent: "pi_test_refund_checkout",
                metadata: { payment_adjustment_id: "paymentAdjustment:refund_checkout" },
            }],
            has_more: false,
        })

        const result = await makeStripeProvider().refundPayment({
            operationId: "paymentAdjustment:refund_checkout",
            amount: 500,
            currency: "cad",
            providerSessionId: "cs_test_refund",
        })

        expect(result).toEqual({ providerResourceId: "re_test_existing_refund", status: "succeeded" })
        expect(createRefund).not.toHaveBeenCalled()
        expect(listCharges).not.toHaveBeenCalled()
    })

    it("retrieves a stored Refund and verifies its local payment and operation", async () => {
        retrieveSession.mockResolvedValue({
            id: "cs_test_refund",
            livemode: false,
            mode: "payment",
            status: "complete",
            payment_status: "paid",
            amount_total: 500,
            currency: "cad",
            payment_intent: "pi_test_refund_checkout",
        })
        retrieveRefund.mockResolvedValue({
            id: "re_test_existing_refund",
            livemode: false,
            amount: 500,
            currency: "cad",
            status: "succeeded",
            payment_intent: "pi_test_refund_checkout",
            metadata: { payment_adjustment_id: "paymentAdjustment:refund_checkout" },
        })

        const result = await makeStripeProvider().reconcileRefund({
            operationId: "paymentAdjustment:refund_checkout",
            amount: 500,
            currency: "cad",
            providerSessionId: "cs_test_refund",
            providerResourceId: "re_test_existing_refund",
        })

        expect(result).toEqual({ providerResourceId: "re_test_existing_refund", status: "succeeded" })
        expect(retrieveRefund).toHaveBeenCalledWith("re_test_existing_refund")
    })

    it("creates a subscription cancellation with the requested timing and stable idempotency", async () => {
        updateSubscription.mockResolvedValue({
            id: "sub_test_cancel",
            livemode: false,
            status: "active",
            cancel_at_period_end: true,
        })

        await expect(makeStripeProvider().cancelSubscription({
            providerSubscriptionId: "sub_test_cancel",
            cancelAtPeriodEnd: true,
            operationId: "paymentAdjustment:cancel_membership",
        })).resolves.toEqual({
            providerSubscriptionId: "sub_test_cancel",
            cancelAtPeriodEnd: true,
        })
        expect(updateSubscription).toHaveBeenCalledWith(
            "sub_test_cancel",
            { cancel_at_period_end: true },
            { idempotencyKey: "paymentAdjustment:cancel_membership:schedule-cancellation" },
        )
    })

    it("normalizes a dispute and correlates it to its completed Checkout Session", async () => {
        retrieveCharge.mockResolvedValue({
            id: "ch_test_dispute",
            object: "charge",
            livemode: false,
            amount: 1000,
            amount_refunded: 0,
            currency: "cad",
            payment_intent: "pi_test_dispute",
            paid: true,
        })
        listInvoicePayments.mockResolvedValue({ data: [] })
        listCheckoutSessions.mockResolvedValue({
            data: [{
                id: "cs_test_dispute",
                livemode: false,
                status: "complete",
                payment_status: "paid",
            }],
        })
        parseEventNotification.mockReturnValue({
            id: "evt_dispute_created",
            type: "v1.charge.dispute.created",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: "dp_test_dispute",
                type: "dispute",
                url: "/v1/disputes/dp_test_dispute",
            },
            fetchRelatedObject: vi.fn().mockResolvedValue({
                id: "dp_test_dispute",
                object: "dispute",
                livemode: false,
                amount: 1000,
                currency: "cad",
                status: "needs_response",
                charge: "ch_test_dispute",
                payment_intent: "pi_test_dispute",
                reason: "product_not_received",
            }),
        })
        const provider = makeStripeProvider()

        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation).toMatchObject({
            action: { type: "payment.adjustment" },
            providerSessionId: "cs_test_dispute",
            resource: {
                type: "payment_adjustment",
                kind: "dispute",
                id: "dp_test_dispute",
                status: "open",
                amount: 1000,
                currency: "cad",
                providerSessionId: "cs_test_dispute",
                reason: "product_not_received",
            },
        })
        expect(listCheckoutSessions).toHaveBeenCalledWith({
            payment_intent: "pi_test_dispute",
            limit: 1,
        })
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
        const provider = makeStripeProvider()

        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation.providerSessionId).toBe(session.id)
        if (expectedCheckoutStatus) {
            expect(confirmation.status).toBe(expectedCheckoutStatus)
        }
        else {
            expect(confirmation).toHaveProperty("status", undefined)
        }
    })

    it("retrieves and normalizes invoice-paid resources for membership workflows", async () => {
        const invoice = {
            object: "invoice",
            id: "in_test_invoice",
            livemode: false,
            status: "paid",
            total: 500,
            amount_paid: 500,
            currency: "cad",
            customer: "cus_test_customer",
            billing_reason: "subscription_cycle",
            period_start: 1798761600,
            period_end: 1798761600,
            status_transitions: { paid_at: 1798761700 },
            parent: {
                subscription_details: {
                    subscription: "sub_test_membership",
                    metadata: { checkout_id: "checkout:membership" },
                },
            },
            lines: {
                data: [{
                    parent: { subscription_item_details: { subscription: "sub_test_membership" } },
                    subscription: null,
                    period: { start: 1798761600, end: 1801440000 },
                }],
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
        const provider = makeStripeProvider()

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).resolves.toMatchObject({
            event: { id: "evt_invoice_paid", type: "v1.invoice.paid" },
            action: { type: "invoice.updated" },
            resource: {
                type: "invoice",
                id: invoice.id,
                status: "paid",
                amount: 500,
                currency: "cad",
                checkoutId: "checkout:membership",
                customerId: "cus_test_customer",
                subscriptionId: "sub_test_membership",
                periodStart: new Date(1798761600 * 1_000),
                periodEnd: new Date(1801440000 * 1_000),
                paidAt: new Date(1798761700 * 1_000),
            },
        })
    })

    it("resolves paid InvoicePayment events to the current paid Invoice", async () => {
        const invoice = {
            object: "invoice",
            id: "in_test_invoice_payment",
            livemode: false,
            status: "paid",
            total: 500,
            currency: "cad",
            customer: "cus_test_customer",
            period_start: 1798761600,
            period_end: 1798761600,
            status_transitions: { paid_at: 1798761700 },
            parent: {
                subscription_details: {
                    subscription: "sub_test_membership",
                    metadata: { checkout_id: "checkout:membership" },
                },
            },
            lines: {
                data: [{
                    parent: { subscription_item_details: { subscription: "sub_test_membership" } },
                    subscription: null,
                    period: { start: 1798761600, end: 1801440000 },
                }],
            },
        }
        retrieveInvoice.mockResolvedValue(invoice)
        parseEventNotification.mockReturnValue({
            id: "evt_invoice_payment_paid",
            type: "v1.invoice_payment.paid",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: "inpay_test_payment",
                type: "invoice_payment",
                url: "/v1/invoice_payments/inpay_test_payment",
            },
            fetchRelatedObject: vi.fn().mockResolvedValue({
                object: "invoice_payment",
                id: "inpay_test_payment",
                livemode: false,
                status: "paid",
                invoice: invoice.id,
            }),
        })
        const provider = makeStripeProvider()

        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(retrieveInvoice).toHaveBeenCalledWith(invoice.id)
        expect(confirmation).toMatchObject({
            event: { id: "evt_invoice_payment_paid", type: "v1.invoice_payment.paid" },
            action: { type: "invoice.updated" },
            resource: {
                type: "invoice",
                id: invoice.id,
                status: "paid",
                checkoutId: "checkout:membership",
                subscriptionId: "sub_test_membership",
                paidAt: new Date(1798761700 * 1_000),
            },
        })
    })

    it("does not process a paid InvoicePayment while its Invoice is still open", async () => {
        retrieveInvoice.mockResolvedValue({
            object: "invoice",
            id: "in_test_partial_payment",
            livemode: false,
            status: "open",
        })
        parseEventNotification.mockReturnValue({
            id: "evt_invoice_payment_partial",
            type: "v1.invoice_payment.paid",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: {
                id: "inpay_test_partial_payment",
                type: "invoice_payment",
                url: "/v1/invoice_payments/inpay_test_partial_payment",
            },
            fetchRelatedObject: vi.fn().mockResolvedValue({
                object: "invoice_payment",
                id: "inpay_test_partial_payment",
                livemode: false,
                status: "paid",
                invoice: "in_test_partial_payment",
            }),
        })
        const provider = makeStripeProvider()

        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation.event.type).toBe("v1.invoice_payment.paid")
        expect(confirmation.resource).toBeUndefined()
    })

    it.each([
        ["failed", "v1.invoice.payment_failed", "open", "failed"],
        ["action-required", "v1.invoice.payment_action_required", "open", "pending"],
        ["voided", "v1.invoice.voided", "open", "void"],
    ] as const)("normalizes a %s invoice event", async (_description, eventType, status, expectedStatus) => {
        const invoice = {
            object: "invoice",
            id: "in_test_normalized",
            livemode: false,
            status,
            total: 500,
            currency: "cad",
            customer: null,
            period_start: 1798761600,
            period_end: 1798761600,
            status_transitions: { paid_at: null },
            parent: null,
        }
        parseEventNotification.mockReturnValue({
            id: "evt_invoice_normalized",
            type: eventType,
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: invoice.id, type: "invoice", url: `/v1/invoices/${invoice.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue(invoice),
        })
        const provider = makeStripeProvider()

        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation.event.type).toBe(eventType)
        expect(confirmation.action).toEqual({ type: "invoice.updated" })
        expect(confirmation.resource).toMatchObject({ type: "invoice", status: expectedStatus })
    })

    it("rejects invalid invoice details and paid events without paid provider state", async () => {
        const invoice = {
            object: "invoice",
            id: "in_test_invalid",
            livemode: false,
            status: "open",
            total: -1,
            currency: "cad",
            customer: null,
            period_start: 1798761600,
            period_end: 1798761600,
            status_transitions: { paid_at: null },
            parent: null,
        }
        parseEventNotification.mockReturnValue({
            id: "evt_invoice_invalid",
            type: "v1.invoice.payment_failed",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: invoice.id, type: "invoice", url: `/v1/invoices/${invoice.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue(invoice),
        })
        const provider = makeStripeProvider()

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned invalid subscription Invoice data.",
        })

        parseEventNotification.mockReturnValue({
            id: "evt_invoice_not_paid",
            type: "v1.invoice.paid",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: invoice.id, type: "invoice", url: `/v1/invoices/${invoice.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue({ ...invoice, total: 500, period_end: 1801440000 }),
        })

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe reported a paid Invoice that is not currently paid.",
        })
    })

    it("retrieves subscription state and rejects live-mode related resources", async () => {
        const subscription = {
            object: "subscription",
            id: "sub_test_membership",
            livemode: false,
            status: "active",
            customer: "cus_test_customer",
            metadata: { checkout_id: "checkout:membership" },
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
        const provider = makeStripeProvider()

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).resolves.toMatchObject({
            action: { type: "subscription.changed" },
            resource: {
                type: "subscription",
                id: subscription.id,
                checkoutId: "checkout:membership",
                customerId: "cus_test_customer",
                cancelAtPeriodEnd: true,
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

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned a live-mode Invoice.",
        })
    })

    it.each([
        "v1.customer.subscription.active",
        "v1.customer.subscription.cancel_at_changed",
    ] as const)("normalizes the %s subscription event", async (eventType) => {
        const subscription = {
            object: "subscription",
            id: "sub_test_membership",
            livemode: false,
            status: "active",
            customer: "cus_test_customer",
            metadata: { checkout_id: "checkout:membership" },
            cancel_at_period_end: true,
        }
        parseEventNotification.mockReturnValue({
            id: "evt_subscription_lifecycle",
            type: eventType,
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: subscription.id, type: "subscription", url: `/v1/subscriptions/${subscription.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue(subscription),
        })
        const provider = makeStripeProvider()

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).resolves.toMatchObject({
            event: { type: eventType },
            action: { type: "subscription.changed" },
            resource: {
                type: "subscription",
                id: subscription.id,
                checkoutId: "checkout:membership",
                cancelAtPeriodEnd: true,
            },
        })
    })

    it("normalizes subscription deletion and validates the provider state", async () => {
        const subscription = {
            object: "subscription",
            id: "sub_test_deleted",
            livemode: false,
            status: "canceled",
            customer: "cus_test_customer",
            metadata: { checkout_id: "checkout:membership" },
            cancel_at_period_end: true,
        }
        parseEventNotification.mockReturnValue({
            id: "evt_subscription_deleted",
            type: "v1.customer.subscription.deleted",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: subscription.id, type: "subscription", url: `/v1/subscriptions/${subscription.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue(subscription),
        })
        const provider = makeStripeProvider()
        const confirmation = await provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")

        expect(confirmation.event.type).toBe("v1.customer.subscription.deleted")
        expect(confirmation.action).toEqual({
            type: "subscription.ended",
            occurredAt: new Date("2026-12-06T12:00:00.000Z"),
        })

        parseEventNotification.mockReturnValue({
            id: "evt_subscription_not_deleted",
            type: "v1.customer.subscription.deleted",
            livemode: false,
            created: "2026-12-06T12:00:00.000Z",
            related_object: { id: subscription.id, type: "subscription", url: `/v1/subscriptions/${subscription.id}` },
            fetchRelatedObject: vi.fn().mockResolvedValue({ ...subscription, status: "active" }),
        })

        await expect(provider.confirmPayment(Buffer.from('{"object":"v2.core.event"}'), "test-signature")).rejects.toMatchObject({
            statusCode: 502,
            statusMessage: "Stripe returned a deleted Subscription without a terminal status.",
        })
    })
})

describe("ProductManager token fulfillment", () => {
    it("uses a single optional result for deferred credit audit lookups", async () => {
        const checkout = makeCheckout("checkout:deferred", "payment", [{
            name: "1,024 tokens",
            price: 500,
            quantity: 1,
            product: "product:token_package_1_v1" as NonNullable<ProviderCheckout["items"][number]["product"]>,
            type: "tokens",
            fulfillment: { tokens: 1024 },
            status: "pending",
        }])
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => ({ checkoutId: checkout.id, order: 0 }),
        })

        await ProductManager.fulfillTokenCheckout(checkout)

        expect(databaseCalls).toHaveLength(1)
        expect(databaseCalls[0].transaction).toBe(true)
        expect(databaseCalls[0].sql).toContain("$checkout.history")
        expect(databaseCalls[0].sql).toContain("IF $deferred = NONE")
    })

    it("does not run product fulfillment for subscription checkouts", async () => {
        const checkout = makeCheckout("checkout:membership", "subscription", [{
            name: "Community membership",
            price: 500,
            quantity: 1,
            product: "product:community_membership_v1",
            type: "membership",
            fulfillment: { tier: "member" },
            status: "pending",
            subscription: { interval: "month" },
        }])
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })
        await ProductManager.fulfillTokenCheckout(checkout)

        expect(databaseCalls).toHaveLength(0)
    })

    it("rejects product checkouts with unsupported fulfillment", async () => {
        const checkout = makeCheckout("checkout:unsupported", "payment", [{
            name: "Community membership",
            price: 500,
            quantity: 1,
            product: "product:community_membership_v1",
            type: "membership",
            fulfillment: { tier: "subscriptionTier:basic" },
            status: "pending",
        }])
        const databaseCalls = stubDatabaseQuery({ execute: () => [] })

        await expect(ProductManager.fulfillTokenCheckout(checkout)).rejects.toMatchObject({
            statusCode: 500,
            statusMessage: "This product checkout has an unsupported fulfillment type.",
        })
        expect(databaseCalls).toHaveLength(0)
    })
})

describe("PaymentService adjustments", () => {
    function makeRefundReview(overrides: Partial<RefundReview> = {}): RefundReview {
        return {
            id: "paymentAdjustment:test_operation",
            kind: "voluntary_refund",
            status: "pending",
            target: "checkout:test_checkout",
            targetType: "checkout",
            owner: { id: "user:payment_test", name: "Payment Test", tokens: 0 },
            amount: 500,
            currency: "cad",
            reservedTokens: 1024,
            createdAt: new Date().toISOString(),
            ...overrides,
        }
    }

    function makeCancellationReview(overrides: Partial<CancellationReview> = {}): CancellationReview {
        return {
            id: "paymentAdjustment:test_cancellation",
            kind: "membership_cancellation",
            status: "pending",
            target: "subscription:test_subscription",
            targetType: "subscription",
            owner: { id: "user:payment_test", name: "Payment Test", tokens: 0 },
            amount: 500,
            currency: "cad",
            reservedTokens: 0,
            cancelAtPeriodEnd: true,
            createdAt: new Date().toISOString(),
            ...overrides,
        }
    }

    function makeRefundContext(overrides: Partial<RefundReview> = {}): RefundContext {
        return {
            ...makeRefundReview(overrides),
            providerSessionId: "cs_test_refund",
        }
    }

    it("sends a reserved refund to the provider and returns its persisted outcome", async () => {
        const reserved = makeRefundContext()
        const completed = makeRefundContext({
            status: "completed",
            providerResourceId: "re_test_refund",
        })
        const results: unknown[] = [{ id: reserved.id }, reserved, { status: "completed" }, completed]
        const databaseCalls = stubDatabaseQuery({ queryValue: () => results.shift() })
        const retryCheck = vi.spyOn(StripePaymentProvider.prototype, "canRetryPaymentOperation").mockReturnValue(true)
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment").mockResolvedValue({
            providerResourceId: "re_test_refund",
            status: "succeeded",
        })
        onTestFinished(() => {
            retryCheck.mockRestore()
            refundPayment.mockRestore()
        })

        const result = await makePaymentService()
            .refund("checkout:test_checkout", "user:payment_test")

        expect(result).toEqual(completed)
        expect(retryCheck).toHaveBeenCalledWith(reserved.createdAt)
        expect(refundPayment).toHaveBeenCalledWith({
            operationId: reserved.id,
            amount: reserved.amount,
            currency: reserved.currency,
            providerSessionId: reserved.providerSessionId,
            providerResourceId: undefined,
        })
        expect(databaseCalls).toHaveLength(4)
        expect(databaseCalls[2].transaction).toBe(true)
        expect(databaseCalls[2].sql).toContain('status = "completed"')
    })

    it("keeps an expired refund in review when reconciliation finds no existing Refund", async () => {
        const reserved = makeRefundContext()
        const results: unknown[] = [{ id: reserved.id }, reserved]
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => results.shift(),
            execute: () => [],
        })
        const retryCheck = vi.spyOn(StripePaymentProvider.prototype, "canRetryPaymentOperation").mockReturnValue(false)
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const reconcileRefund = vi.spyOn(StripePaymentProvider.prototype, "reconcileRefund").mockResolvedValue(undefined)
        onTestFinished(() => {
            retryCheck.mockRestore()
            refundPayment.mockRestore()
            reconcileRefund.mockRestore()
        })

        await expect(makePaymentService()
            .refund("checkout:test_checkout", "user:payment_test"))
            .rejects.toMatchObject({ statusCode: 409 })

        expect(refundPayment).not.toHaveBeenCalled()
        expect(reconcileRefund).toHaveBeenCalledWith({
            operationId: reserved.id,
            amount: reserved.amount,
            currency: reserved.currency,
            providerSessionId: reserved.providerSessionId,
            providerResourceId: undefined,
        })
        expect(databaseCalls).toHaveLength(3)
        expect(databaseCalls[2].sql).toContain('status = "review"')
    })

    it("reconciles an expired refund before returning its verified provider outcome", async () => {
        const reserved = makeRefundContext({
            status: "review",
            providerResourceId: "re_test_existing",
        })
        const completed = makeRefundContext({
            status: "completed",
            providerResourceId: "re_test_existing",
        })
        const results: unknown[] = [{ id: reserved.id }, reserved, { status: "completed" }, completed]
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => results.shift(),
            execute: () => [],
        })
        const retryCheck = vi.spyOn(StripePaymentProvider.prototype, "canRetryPaymentOperation").mockReturnValue(false)
        const reconcileRefund = vi.spyOn(StripePaymentProvider.prototype, "reconcileRefund").mockResolvedValue({
            providerResourceId: "re_test_existing",
            status: "succeeded",
        })
        onTestFinished(() => {
            retryCheck.mockRestore()
            reconcileRefund.mockRestore()
        })

        const result = await makePaymentService()
            .refund("checkout:test_checkout", "user:payment_test")

        expect(result).toEqual(completed)
        expect(reconcileRefund).toHaveBeenCalledWith({
            operationId: reserved.id,
            amount: reserved.amount,
            currency: reserved.currency,
            providerSessionId: reserved.providerSessionId,
            providerResourceId: reserved.providerResourceId,
        })
        expect(databaseCalls).toHaveLength(5)
        expect(databaseCalls[3].transaction).toBe(true)
    })

    it("schedules cancellation at period end without requesting a refund", async () => {
        const cancellation = {
            ...makeCancellationReview({
                id: "paymentAdjustment:membership_cancellation_period_end",
                cancelAtPeriodEnd: true,
            }),
            providerSubscriptionId: "sub_test_membership",
        }
        const startCancellation = vi.spyOn(CancellationManager.prototype, "startCancellation").mockResolvedValue(cancellation)
        const completeProviderCancellation = vi.spyOn(CancellationManager.prototype, "completeProviderCancellation").mockResolvedValue()
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId: "sub_test_membership",
            cancelAtPeriodEnd: true,
        })
        onTestFinished(() => {
            startCancellation.mockRestore()
            completeProviderCancellation.mockRestore()
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        const result = await makePaymentService()
            .cancelMembership("subscription:test_subscription", "user:payment_test")

        expect(result).toMatchObject({ status: "completed", cancelAtPeriodEnd: true, reservedTokens: 0 })
        expect(refundPayment).not.toHaveBeenCalled()
        expect(cancelSubscription).toHaveBeenCalledWith({
            providerSubscriptionId: "sub_test_membership",
            cancelAtPeriodEnd: true,
            operationId: cancellation.id,
        })
    })

    it("keeps a membership active when its associated refund needs review", async () => {
        const cancellation = {
            ...makeCancellationReview({
                id: "paymentAdjustment:membership_cancellation_test",
                kind: "membership_cancellation",
                target: "subscription:test_subscription",
                targetType: "subscription",
                cancelAtPeriodEnd: false,
            }),
            providerSubscriptionId: "sub_test_membership",
            refundTargetId: "subscriptionInvoice:test_invoice",
        }
        const refundNeedsReview = makeRefundContext({
            status: "review",
            reason: "provider_conflict",
        })
        const results: unknown[] = [
            cancellation,
            { id: refundNeedsReview.id },
            refundNeedsReview,
        ]
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => results.shift(),
            execute: () => [],
        })
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        await expect(makePaymentService()
            .cancelMembership("subscription:test_subscription", "user:payment_test")
        ).rejects.toMatchObject({ statusCode: 502 })

        expect(refundPayment).not.toHaveBeenCalled()
        expect(cancelSubscription).not.toHaveBeenCalled()
        expect(databaseCalls).toHaveLength(4)
        expect(databaseCalls[3].sql).toContain('status = "review"')
    })

    it("does not cancel immediately while an invoice refund is pending", async () => {
        const cancellation = {
            ...makeCancellationReview({
                id: "paymentAdjustment:membership_cancellation_pending",
                kind: "membership_cancellation",
                target: "subscription:test_subscription",
                targetType: "subscription",
                cancelAtPeriodEnd: false,
            }),
            providerSubscriptionId: "sub_test_membership",
            refundTargetId: "subscriptionInvoice:test_invoice",
        }
        const refundPending = makeRefundContext({ status: "pending" })
        const results: unknown[] = [
            cancellation,
            { id: refundPending.id },
            refundPending,
        ]
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => results.shift(),
            execute: () => [],
        })
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        await expect(makePaymentService()
            .cancelMembership("subscription:test_subscription", "user:payment_test"))
            .rejects.toMatchObject({ statusCode: 502 })

        expect(refundPayment).not.toHaveBeenCalled()
        expect(cancelSubscription).not.toHaveBeenCalled()
        expect(databaseCalls).toHaveLength(4)
        expect(databaseCalls[3].sql).toContain('status = "review"')
    })

    it.each(["failed", "canceled"] as const)("schedules cancellation at period end after a %s Refund outcome", async refundStatus => {
        const cancellation = {
            ...makeCancellationReview({
                id: "paymentAdjustment:membership_cancellation_failed_refund",
                kind: "membership_cancellation",
                target: "subscription:test_subscription",
                targetType: "subscription",
                cancelAtPeriodEnd: false,
            }),
            providerSubscriptionId: "sub_test_membership",
            refundTargetId: "subscriptionInvoice:test_invoice",
        }
        const refundOutcome = makeRefundContext({ status: refundStatus })
        const results: unknown[] = [cancellation, { id: refundOutcome.id }, refundOutcome, { status: "completed" }]
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => results.shift(),
            execute: () => [],
        })
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId: "sub_test_membership",
            cancelAtPeriodEnd: true,
        })
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const applyProviderCancellationTiming = vi.spyOn(CancellationManager.prototype, "applyProviderCancellationTiming").mockResolvedValue()
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
            applyProviderCancellationTiming.mockRestore()
        })

        const result = await makePaymentService()
            .cancelMembership("subscription:test_subscription", "user:payment_test")

        expect(result).toMatchObject({ status: "completed", cancelAtPeriodEnd: true })
        expect(cancelSubscription).toHaveBeenCalledWith({
            providerSubscriptionId: "sub_test_membership",
            cancelAtPeriodEnd: true,
            operationId: cancellation.id,
        })
        expect(refundPayment).not.toHaveBeenCalled()
        expect(applyProviderCancellationTiming).toHaveBeenCalledWith("subscription:test_subscription", true)
        expect(databaseCalls).toHaveLength(5)
        expect(databaseCalls[3].parameters.cancelAtPeriodEnd).toBe(true)
    })

    it("marks an indeterminate provider cancellation for review", async () => {
        const cancellation = {
            ...makeCancellationReview({
                id: "paymentAdjustment:membership_cancellation_uncertain",
                kind: "membership_cancellation",
                target: "subscription:test_subscription",
                targetType: "subscription",
                cancelAtPeriodEnd: true,
            }),
            providerSubscriptionId: "sub_test_membership",
        }
        const databaseCalls = stubDatabaseQuery({
            queryValue: () => cancellation,
            execute: () => [],
        })
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
            .mockRejectedValue(new Error("Provider response was lost."))
        const applyProviderCancellationTiming = vi.spyOn(CancellationManager.prototype, "applyProviderCancellationTiming").mockResolvedValue()
        onTestFinished(() => {
            cancelSubscription.mockRestore()
            applyProviderCancellationTiming.mockRestore()
        })

        await expect(makePaymentService()
            .cancelMembership("subscription:test_subscription", "user:payment_test"))
            .rejects.toMatchObject({ statusCode: 502 })

        expect(databaseCalls).toHaveLength(2)
        expect(databaseCalls[1].sql).toContain('status = "review"')
        expect(applyProviderCancellationTiming).not.toHaveBeenCalled()
    })
})
