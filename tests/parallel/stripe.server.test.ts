import { describe, expect, it, onTestFinished, vi } from "vitest"
import Stripe from "stripe"
import type { AppSettings, SubscriptionTier, User } from "../../shared/types"
import { PaymentOperationError } from "../../shared/types/payments"
import type { Checkout, MembershipOffer, PaymentAdjustmentResource, PaymentConfirmation, PaymentHistory, Product, SubscriptionInvoice, TokenPackageOffer } from "../../shared/types/payments"
import type { MembershipHistoryItem, PaymentRecovery, ProductCatalog, ProductDraftInput, ProviderAdjustmentReview, UserProfileView } from "../../shared/types/requests"
import { extractId, parseRecordId } from "../../shared/utils/records"
import { CheckoutManager } from "../../server/utils/payments/CheckoutManager"
import { CancellationManager } from "../../server/utils/payments/CancellationManager"
import { PaymentEventManager } from "../../server/utils/payments/PaymentEventManager"
import { RefundManager } from "../../server/utils/payments/RefundManager"
import { PaymentService } from "../../server/utils/payments/PaymentService"
import { StripePaymentProvider } from "../../server/utils/payments/StripePaymentProvider"
import { ProductManager } from "../../server/utils/payments/ProductManager"
import { SubscriptionManager } from "../../server/utils/payments/SubscriptionManager"
import { NotificationManager } from "../../server/utils/repos/NotificationManager"
import { tokenBalanceLimit } from "../../shared/utils/tokens"
import { installDatabaseQueryBridge as installTestDatabaseQueryBridge } from "../utils/test-database-query"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")
const paymentProviderConfig = {
    payments: { provider: "stripe", currency: "cad" },
    stripe: { secretKey: "sk_test_example", webhookSecret: "whsec_test_example" },
    public: { baseUrl: "https://forum.example.test" },
}

function recordSql(recordId: string) {
    const match = /^([a-zA-Z][A-Za-z0-9_]*):([A-Za-z0-9_-]+)$/.exec(recordId)
    if (!match) throw new Error(`Invalid test record ID: ${recordId}`)
    return recordId
}

async function getProductId(key: string): Promise<string> {
    const [[product]] = await admin.query<{ id: string }[][]>(`
        SELECT id FROM product
        WHERE key = ${JSON.stringify(key)} AND version = 1
        LIMIT 1
    `)
    if (!product) throw new Error(`Seeded product ${key} was not found.`)
    return product.id
}

async function createMembershipCheckout(userId: string, checkoutId: string, interval: "week" | "month" | "year"): Promise<Checkout> {
    const membershipId = await getProductId("membership-basic-monthly")
    const checkoutRecord = recordSql(checkoutId)
    const sessionId = `cs_test_${uniqueTestId(12)}`
    await admin.query(`
        CREATE ONLY ${checkoutRecord} SET
            user = ${recordSql(userId)},
            provider = { sessionId: ${JSON.stringify(sessionId)} },
            mode = "subscription",
            items = [{
                name: "Basic",
                price: 500,
                quantity: 1,
                product: ${recordSql(membershipId)},
                type: "membership",
                fulfillment: { tier: "basic" },
                subscription: { interval: ${JSON.stringify(interval)} },
                status: "pending"
            }],
            status = "open",
            reservation = "membership",
            currency = "cad";
    `)
    const [[checkout]] = await admin.query<Checkout[][]>(`
        SELECT id, user, provider, mode, items, status, total, currency,
            expiresAt, completedAt, createdAt, updatedAt
        FROM checkout
        WHERE id = ${checkoutRecord}
        LIMIT 1
    `)
    if (!checkout) throw new Error("Membership test checkout was not created.")
    return checkout
}

interface DirectRefundMembershipFixture {
    checkoutId: string
    subscriptionId: string
    invoiceId: string
    olderInvoiceId: string
    benefitId: string
    providerInvoiceId: string
    providerSubscriptionId: string
}

async function createDirectRefundMembership(ownerId: string, suffix: string): Promise<DirectRefundMembershipFixture> {
    const checkoutId = `checkout:directRefund${suffix}`
    const subscriptionId = `subscription:directRefund${suffix}`
    const invoiceId = `subscriptionInvoice:directRefund${suffix}`
    const olderInvoiceId = `subscriptionInvoice:olderDirectRefund${suffix}`
    const benefitId = `subscriptionBenefit:directRefund${suffix}`
    const providerInvoiceId = `in_test_direct_refund_${suffix}`
    const providerSubscriptionId = `sub_test_direct_refund_${suffix}`
    const userRecord = recordSql(ownerId)
    const checkoutRecord = recordSql(checkoutId)
    const subscriptionRecord = recordSql(subscriptionId)
    const invoiceRecord = recordSql(invoiceId)
    const olderInvoiceRecord = recordSql(olderInvoiceId)
    const benefitRecord = recordSql(benefitId)

    await createMembershipCheckout(ownerId, checkoutId, "month")
    await admin.query(`
        UPDATE ${userRecord} SET tokens = 1024;
        UPDATE ${checkoutRecord} SET
            status = "complete",
            provider.subscriptionId = ${JSON.stringify(providerSubscriptionId)};
        CREATE ONLY ${subscriptionRecord} SET
            checkout = ${checkoutRecord},
            status = "active",
            startsAt = time::now() - 1d,
            expiresAt = time::now() + 30d,
            cancelAtExpiry = false;
        CREATE ONLY ${olderInvoiceRecord} SET
            subscription = ${subscriptionRecord},
            provider = { invoiceId: ${JSON.stringify(`in_test_older_refund_${suffix}`)} },
            status = "paid",
            amount = 500,
            currency = "cad",
            periodStart = time::now() - 2d,
            periodEnd = time::now() - 1d,
            paidAt = time::now() - 1m;
        CREATE ONLY ${invoiceRecord} SET
            subscription = ${subscriptionRecord},
            provider = { invoiceId: ${JSON.stringify(providerInvoiceId)} },
            status = "paid",
            amount = 500,
            currency = "cad",
            periodStart = time::now() - 1d,
            periodEnd = time::now() + 30d,
            paidAt = time::now();
        CREATE ONLY ${benefitRecord} SET
            invoice = ${invoiceRecord},
            type = "token_stipend",
            status = "applied",
            details = { tokens: 1024, interval: "month" };
    `)

    return { checkoutId, subscriptionId, invoiceId, olderInvoiceId, benefitId, providerInvoiceId, providerSubscriptionId }
}

async function deleteDirectRefundMembership(fixture: DirectRefundMembershipFixture): Promise<void> {
    const checkoutRecord = recordSql(fixture.checkoutId)
    const subscriptionRecord = recordSql(fixture.subscriptionId)
    const invoiceRecord = recordSql(fixture.invoiceId)
    const olderInvoiceRecord = recordSql(fixture.olderInvoiceId)
    const benefitRecord = recordSql(fixture.benefitId)
    await admin.query(`
        DELETE paymentHistory WHERE target = ${checkoutRecord}
            OR target = ${subscriptionRecord}
            OR target = ${invoiceRecord}
            OR target = ${olderInvoiceRecord}
            OR target = ${benefitRecord}
            OR target IN (
                SELECT VALUE id FROM paymentAdjustment
                WHERE target = ${invoiceRecord} OR target = ${olderInvoiceRecord} OR target = ${subscriptionRecord}
            );
        DELETE paymentAdjustment WHERE target = ${invoiceRecord}
            OR target = ${olderInvoiceRecord}
            OR target = ${subscriptionRecord};
        DELETE paymentEvent WHERE checkout = ${checkoutRecord}
            OR subscription = ${subscriptionRecord}
            OR invoice IN [${invoiceRecord}, ${olderInvoiceRecord}];
        DELETE ${benefitRecord};
        DELETE ${invoiceRecord};
        DELETE ${olderInvoiceRecord};
        DELETE ${subscriptionRecord};
        DELETE ${checkoutRecord};
    `)
}

async function createAuditCheckout(userId: string, checkoutId: string): Promise<void> {
    await admin.query(`
        CREATE ONLY ${recordSql(checkoutId)} SET
            user = ${recordSql(userId)},
            provider = {},
            mode = "payment",
            items = [{ name: "Audit test", price: 500, quantity: 1, status: "pending" }],
            status = "creating",
            currency = "cad";
    `)
}

function makeInvoiceConfirmation(input: {
    checkoutId: string
    eventId: string
    eventType: string
    invoiceId: string
    paidAt?: number
    periodEnd: number
    periodStart: number
    status: SubscriptionInvoice["status"]
    subscriptionId: string
}): PaymentConfirmation {
    return {
        event: {
            id: input.eventId,
            type: input.eventType,
            time: "2030-01-01T00:02:00.000Z",
        },
        action: { type: "invoice.updated" },
        resource: {
            type: "invoice",
            id: input.invoiceId,
            status: input.status,
            amount: 500,
            currency: "cad",
            checkoutId: input.checkoutId,
            customerId: "cus_test_membership",
            subscriptionId: input.subscriptionId,
            periodStart: new Date(input.periodStart * 1_000),
            periodEnd: new Date(input.periodEnd * 1_000),
            paidAt: input.paidAt === undefined ? undefined : new Date(input.paidAt * 1_000),
        },
    }
}

function makeCheckoutConfirmation(input: {
    checkoutId: string
    eventId: string
    eventType: string
    sessionId: string
    status: "complete" | "expired"
}): PaymentConfirmation {
    return {
        event: { id: input.eventId, type: input.eventType },
        related: { id: input.sessionId, type: "checkout.session" },
        resource: {
            type: "checkout_session",
            id: input.sessionId,
            mode: "payment",
            status: input.status,
            paid: input.status === "complete",
            amountTotal: 500,
            currency: "cad",
            checkoutId: input.checkoutId,
        },
        providerSessionId: input.sessionId,
        status: input.status,
    }
}

function installDatabaseQueryBridge() {
    installTestDatabaseQueryBridge(admin)
}

describe("Store purchase authorization", () => {
    it.each(["resume", "retry"])("requires authentication to %s a store checkout", async (action) => {
        const anonymousResponse = await fetch(`/api/store/purchases/${action}`, {
            method: "POST",
            body: { checkoutId: "checkout:anonymous" },
        })
        expectStatus(anonymousResponse, 401)
    })

    it("routes owned subscription retries through the membership workflow", async () => {
        const checkoutId = `checkout:retryMembership${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const membershipProductId = await getProductId("membership-basic-monthly")

        try {
            await admin.query(`
                CREATE ONLY ${checkoutRecord} SET
                    user = ${recordSql(admin.user.id)},
                    provider = {},
                    mode = "subscription",
                    items = [{
                        name: "Basic",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(membershipProductId)},
                        type: "membership",
                        fulfillment: { tier: "basic" },
                        subscription: { interval: "month" },
                        status: "pending"
                    }],
                    status = "open",
                    total = 500,
                    currency = "cad";
            `)

            expectStatus(await admin.fetchRaw("/api/store/purchases/retry", {
                method: "POST",
                body: { checkoutId },
            }), 409, "membership retry must require an expired or failed checkout")
        }
        finally {
            await admin.query(`DELETE ${checkoutRecord}`)
        }
    })

    it("requires authentication to view purchase logs", async () => {
        expectStatus(await fetch("/api/store/purchases/logs"), 401)
    })

    it("requires authentication to start a subscription checkout", async () => {
        const response = await fetch("/api/store/subscriptions/checkout", { method: "POST" })
        expectStatus(response, 401)
    })

})

describe("Checkout settings and membership reservations", () => {
    testWithSettings("prevents duplicate checkouts until cancellation, failure, or expiry releases the reservation", async ({ temporaryAccounts, appSettings }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("MemDuplicate", `Test${uniqueTestId(12)}!`)
        const offerId = uniqueTestId(16)
        const productId = `product:membershipDuplicate${offerId}`
        const productRecord = recordSql(productId)
        const alternateProductId = `product:membershipAlternate${offerId}`
        const alternateProductRecord = recordSql(alternateProductId)
        const paymentManager = new CheckoutManager()
        const checkoutIds: string[] = []
        const subscriptionId = `subscription:memberDuplicate${uniqueTestId(16)}`
        let productCreated = false
        let alternateProductCreated = false
        let subscriptionCreated = false

        try {
            expectStatus(await appSettings.update({
                ...appSettings.original,
                tokens: { ...appSettings.original.tokens, enabled: true },
                payments: {
                    ...appSettings.original.payments,
                    checkout: { enabled: true },
                    store: { enabled: true },
                    subscriptions: { enabled: true },
                },
            }), 200)

            await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")
            await admin.query(`
                CREATE ONLY ${productRecord} SET
                    type = "membership",
                    status = "active",
                    key = ${JSON.stringify(`membership-duplicate-${offerId.toLowerCase()}`)},
                    version = 1,
                    name = "Test membership",
                    price = 500,
                    billing = { mode: "subscription", interval: "month" },
                    fulfillment = { tier: subscriptionTier:basic };
            `)
            productCreated = true
            await admin.query(`
                CREATE ONLY ${alternateProductRecord} SET
                    type = "membership",
                    status = "active",
                    key = ${JSON.stringify(`membership-alternate-${offerId.toLowerCase()}`)},
                    version = 1,
                    name = "Alternate test membership",
                    price = 1000,
                    billing = { mode: "subscription", interval: "month" },
                    fulfillment = { tier: subscriptionTier:basic };
            `)
            alternateProductCreated = true
            const request = {
                ...await new SubscriptionManager().prepareMembershipCheckout(account.user.id, productId),
                currency: paymentProviderConfig.payments.currency,
            }
            const alternateRequest = {
                ...await new SubscriptionManager().prepareMembershipCheckout(account.user.id, alternateProductId),
                currency: paymentProviderConfig.payments.currency,
            }
            const attempts = await Promise.allSettled([
                paymentManager.createSubscriptionCheckout(request),
                paymentManager.createSubscriptionCheckout(alternateRequest),
            ])
            const created = attempts.filter((attempt): attempt is PromiseFulfilledResult<Checkout> => attempt.status === "fulfilled")
            const rejected = attempts.filter((attempt): attempt is PromiseRejectedResult => attempt.status === "rejected")
            checkoutIds.push(...created.map(attempt => attempt.value.id))
            expect(created).toHaveLength(1)
            expect(rejected).toHaveLength(1)
            expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 })

            const initialCheckout = created[0]?.value
            if (!initialCheckout) throw new Error("The initial membership Checkout was not created.")
            expect(initialCheckout.reservation).toBe("membership")
            const otherRequest = initialCheckout.items[0]?.product === productId ? alternateRequest : request
            await expect(paymentManager.createSubscriptionCheckout(otherRequest)).rejects.toMatchObject({ statusCode: 409 })

            const subscriptionRecord = recordSql(subscriptionId)
            await admin.query(`
                UPDATE ${recordSql(initialCheckout.id)} SET status = "complete";
                CREATE ONLY ${subscriptionRecord} SET
                    checkout = ${recordSql(initialCheckout.id)},
                    status = "pending";
            `)
            subscriptionCreated = true

            for (const status of ["pending", "active", "overdue"] as const) {
                await admin.query(`UPDATE ${subscriptionRecord} SET status = ${JSON.stringify(status)};`)
                await expect(paymentManager.createSubscriptionCheckout(request)).rejects.toMatchObject({ statusCode: 409 })
                await expect(paymentManager.createSubscriptionCheckout(alternateRequest)).rejects.toMatchObject({ statusCode: 409 })
            }

            await admin.query(`UPDATE ${subscriptionRecord} SET status = "active";`)
            await new CancellationManager(paymentProviderConfig.payments.currency)
                .applyProviderCancellationTiming(subscriptionId, true)
            const [[scheduledCheckout]] = await admin.query<{ reservation?: string }[][]>(`
                SELECT reservation FROM checkout WHERE id = ${recordSql(initialCheckout.id)} LIMIT 1
            `)
            expect(scheduledCheckout?.reservation).toBe("membership")
            await expect(paymentManager.createSubscriptionCheckout(alternateRequest)).rejects.toMatchObject({ statusCode: 409 })

            await PaymentService.fromRuntimeConfig(paymentProviderConfig).processSubscriptionConfirmation({
                event: {
                    id: `evt_subscription_cancel_${uniqueTestId(12)}`,
                    type: "v1.customer.subscription.deleted",
                },
                action: { type: "subscription.ended", occurredAt: new Date("2030-01-01T00:00:00.000Z") },
                resource: {
                    type: "subscription",
                    id: `sub_test_${uniqueTestId(12)}`,
                    checkoutId: initialCheckout.id,
                    cancelAtPeriodEnd: false,
                },
            })
            const repurchase = await paymentManager.createSubscriptionCheckout(otherRequest)
            checkoutIds.push(repurchase.id)
            expect(repurchase.status).toBe("creating")

            await paymentManager.failCheckout(repurchase.id)
            const afterFailure = await paymentManager.createSubscriptionCheckout(request)
            checkoutIds.push(afterFailure.id)

            await paymentManager.markCheckoutExpired(afterFailure.id)
            const afterExpiry = await paymentManager.createSubscriptionCheckout(alternateRequest)
            checkoutIds.push(afterExpiry.id)
        }
        finally {
            if (checkoutIds.length) {
                const checkoutRecords = checkoutIds.map(recordSql).join(",")
                const subscriptionRecord = recordSql(subscriptionId)
                await admin.query(`
                    DELETE paymentHistory WHERE target IN [${checkoutRecords}]
                        OR ${subscriptionCreated ? `target = ${subscriptionRecord}` : "false"};
                    DELETE subscription WHERE checkout IN [${checkoutRecords}];
                    DELETE checkout WHERE id IN [${checkoutRecords}];
                `)
            }
            if (productCreated) await admin.query(`DELETE ${productRecord};`)
            if (alternateProductCreated) await admin.query(`DELETE ${alternateProductRecord};`)
            await admin.query(`UPDATE ${recordSql(account.user.id)} SET tokens = 0;`)
        }
    })

    testWithSettings("resolves profile membership actions from the authenticated user's membership", async ({ temporaryAccounts }) => {
        const account = await temporaryAccounts.create("ProfMember", `Test${uniqueTestId(12)}!`)

        expectStatus(await account.fetchRaw("/api/profile/membership"), 404, "profile membership when none exists")
        expectStatus(await fetch("/api/profile/membership"), 401, "unauthenticated profile membership")
        expectStatus(await account.fetchRaw("/api/profile/membership/cancel", {
            method: "POST",
            body: { membershipId: "subscription:another-user" },
        }), 404, "cancel without a current membership")
        expectStatus(await account.fetchRaw("/api/profile/membership/refund", {
            method: "POST",
            body: { invoiceId: "subscriptionInvoice:another-user" },
        }), 404, "refund without a current membership")
    })

    testWithSettings("rejects stale targets confirmed in Purchase History", async ({ temporaryAccounts }) => {
        const account = await temporaryAccounts.create("ConfirmMemb", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(account.user.id, uniqueTestId(16))

        try {
            expectStatus(await account.fetchRaw("/api/profile/membership/cancel?expectedMembershipId=previous", {
                method: "POST",
            }), 400, "invalid confirmed membership ID")
            expectStatus(await account.fetchRaw("/api/profile/membership/cancel?expectedMembershipId=subscription%3Aprevious", {
                method: "POST",
            }), 409, "confirmed membership is no longer current")
            const olderInvoiceId = encodeURIComponent(fixture.olderInvoiceId)
            expectStatus(await account.fetchRaw(`/api/profile/membership/refund?expectedInvoiceId=${olderInvoiceId}`, {
                method: "POST",
            }), 409, "confirmed invoice is no longer latest")

            const membership = await account.fetch<MembershipHistoryItem>("/api/profile/membership")
            expect(membership).toMatchObject({
                id: fixture.subscriptionId,
                latestInvoiceId: fixture.invoiceId,
                cancelAtExpiry: false,
                adjustments: [],
            })
            expect(membership.invoices.flatMap(invoice => invoice.adjustments ?? [])).toEqual([])
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("persists and validates the payment capability settings", async ({ appSettings }) => {
        const original = appSettings.original
        expect(original.payments.checkout.enabled).toBe(false)
        expect(original.tokens.enabled).toBe(true)
        expect(original.payments.store.enabled).toBe(false)
        expect(original.payments.products.enabled).toBe(false)
        expect(original.payments.subscriptions.enabled).toBe(false)

        const invalidSettings = [
            {
                ...original,
                payments: {
                    ...original.payments,
                    checkout: { enabled: "true" as unknown as boolean },
                },
            },
            {
                ...original,
                tokens: { enabled: "false" as unknown as boolean },
            },
        ]
        for (const settings of invalidSettings) {
            expectStatus(await admin.fetchRaw("/api/admin/settings/default/update", {
                method: "POST",
                body: settings,
            }), 400)
        }
        expect(await admin.fetch("/api/settings/default")).toEqual(original)

        const updatedSettings = {
            ...original,
            tokens: { enabled: true },
            payments: {
                ...original.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                products: { enabled: true },
                subscriptions: { enabled: true },
            },
        }
        expectStatus(await appSettings.update(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.payments.checkout.enabled).toBe(true)
        expect(savedSettings.payments.store.enabled).toBe(true)
        expect(savedSettings.payments.products.enabled).toBe(true)
        expect(savedSettings.payments.subscriptions.enabled).toBe(true)
        expect(savedSettings.tokens.enabled).toBe(true)
    })

})

describe("Subscription tiers", () => {
    testWithSettings("restricts tier management to admins", async ({ temporaryAccounts }) => {
        const member = await temporaryAccounts.create("TierViewer", `Test${uniqueTestId(12)}!`)

        expectStatus(await fetch("/api/admin/subscription/tier"), 401)
        expectStatus(await fetch("/api/admin/subscription/tier/create", { method: "POST", body: {} }), 401)
        expectStatus(await fetch("/api/membership/tiers"), 200)
        expectStatus(await member.fetchRaw("/api/admin/subscription/tier"), 403)
        expectStatus(await member.fetchRaw("/api/admin/subscription/tier/create", { method: "POST", body: {} }), 403)
    })

    it("creates and lists shared ordered tiers", async () => {
        const tierName = `Supporter ${uniqueTestId(8)}`
        const level = Number.parseInt(uniqueTestId(8), 16) + 1
        let tierId: string | undefined

        try {
            const extraField = await admin.fetchRaw("/api/admin/subscription/tier/create", {
                method: "POST",
                body: { name: tierName, level, status: "active" },
            })
            expectStatus(extraField, 400)
            expect(extraField._data).toMatchObject({ message: "status: is not an allowed field" })

            const tier = await admin.fetch<SubscriptionTier>("/api/admin/subscription/tier/create", {
                method: "POST",
                body: { name: tierName, level },
            })
            tierId = tier.id
            expect(tier).toMatchObject({ name: tierName, level })

            const tiers = await admin.fetch<SubscriptionTier[]>("/api/admin/subscription/tier")
            expect(tiers).toContainEqual(expect.objectContaining({
                id: tier.id,
                name: tierName,
                level,
            }))

            const duplicateLevel = await admin.fetchRaw("/api/admin/subscription/tier/create", {
                method: "POST",
                body: { name: `Higher ${uniqueTestId(8)}`, level },
            })
            expectStatus(duplicateLevel, 409)

            const duplicateName = await admin.fetchRaw("/api/admin/subscription/tier/create", {
                method: "POST",
                body: { name: tierName, level: level + 1 },
            })
            expectStatus(duplicateName, 409)

            const invalidLevel = await admin.fetchRaw("/api/admin/subscription/tier/create", {
                method: "POST",
                body: { name: `Invalid level ${uniqueTestId(8)}`, level: 0 },
            })
            expectStatus(invalidLevel, 400)
        }
        finally {
            if (tierId) await admin.query(`DELETE ${recordSql(tierId)};`)
        }
    })
})

describe("Product catalog", () => {
    testWithSettings("restricts Product catalog reads to admins", async ({ temporaryAccounts }) => {
        const member = await temporaryAccounts.create("CatViewer", `Test${uniqueTestId(12)}!`)

        expectStatus(await fetch("/api/admin/products"), 401)
        expectStatus(await member.fetchRaw("/api/admin/products"), 403)
    })

    it("validates Product drafts on create and update", async () => {
        const key = `catalog-validation-${uniqueTestId(12)}`
        const draft: ProductDraftInput = {
            type: "test-item",
            key,
            name: "Catalog validation product",
            price: 100,
            billing: { mode: "payment" },
            fulfillment: { label: "test" },
        }

        try {
            const invalidCreate = await admin.fetchRaw("/api/admin/products/create", {
                method: "POST",
                body: { ...draft, type: "Invalid Type" },
            })
            expectStatus(invalidCreate, 400)

            const invalidTokens = await admin.fetchRaw("/api/admin/products/create", {
                method: "POST",
                body: { ...draft, type: "tokens", billing: { mode: "invalid", interval: "invalid" }, fulfillment: { tokens: 1 } },
            })
            expectStatus(invalidTokens, 400)
            expect(invalidTokens._data).toMatchObject({
                message: "billing.mode: must be one of: payment. billing.interval: must be omitted for one-time token products",
            })

            const product = await admin.fetch<Product>("/api/admin/products/create", {
                method: "POST",
                body: draft,
            })
            const productId = parseRecordId(product.id)?.id
            if (!productId) throw new Error(`Invalid product ID: ${product.id}`)

            const invalidUpdate = await admin.fetchRaw(`/api/admin/products/${productId}/update`, {
                method: "POST",
                body: {
                    ...draft,
                    type: "membership",
                    billing: { mode: "invalid", interval: "invalid" },
                    fulfillment: { tier: "subscriptionTier:test" },
                },
            })
            expectStatus(invalidUpdate, 400)
            expect(invalidUpdate._data).toMatchObject({
                message: "billing.mode: must be one of: subscription. billing.interval: must be one of: week, month, year",
            })
        }
        finally {
            await admin.query(`DELETE product WHERE key = ${JSON.stringify(key)};`)
        }
    })

    it("stores shared tier references on membership Products", async () => {
        const tierId = `subscriptionTier:productTier${uniqueTestId(12)}`
        const key = `membership-tier-${uniqueTestId(12)}`
        const tierName = `Membership tier ${uniqueTestId(8)}`
        const level = Number.parseInt(uniqueTestId(8), 16) + 1
        await admin.query(`
            CREATE ONLY ${tierId} SET name = ${JSON.stringify(tierName)}, level = ${level};
        `)

        try {
            const product = await admin.fetch<Product>("/api/admin/products/create", {
                method: "POST",
                body: {
                    type: "membership",
                    key,
                    name: "Shared tier offer",
                    price: 0,
                    billing: { mode: "subscription", interval: "month" },
                    fulfillment: { tier: tierId },
                },
            })
            expect(product).toMatchObject({
                type: "membership",
                price: 0,
                fulfillment: { tier: tierId },
            })

            const invalidRecord = await admin.fetchRaw("/api/admin/products/create", {
                method: "POST",
                body: {
                    type: "membership",
                    key: `${key}-missing`,
                    name: "Invalid tier offer",
                    price: 500,
                    billing: { mode: "subscription", interval: "month" },
                    fulfillment: { tier: `product:${uniqueTestId(12)}` },
                },
            })
            expectStatus(invalidRecord, 400)

            const legacyLabel = await admin.fetchRaw("/api/admin/products/create", {
                method: "POST",
                body: {
                    type: "membership",
                    key: `${key}-legacy`,
                    name: "Legacy tier label offer",
                    price: 500,
                    billing: { mode: "subscription", interval: "month" },
                    fulfillment: { tier: "member" },
                },
            })
            expectStatus(legacyLabel, 400)

            const oldField = await admin.fetchRaw("/api/admin/products/create", {
                method: "POST",
                body: {
                    type: "membership",
                    key: `${key}-old-field`,
                    name: "Old tier field offer",
                    price: 500,
                    billing: { mode: "subscription", interval: "month" },
                    fulfillment: { subscriptionTier: tierId },
                },
            })
            expectStatus(oldField, 400)
        }
        finally {
            await admin.query(`DELETE product WHERE key = ${JSON.stringify(key)} OR key = ${JSON.stringify(`${key}-missing`)} OR key = ${JSON.stringify(`${key}-legacy`)} OR key = ${JSON.stringify(`${key}-old-field`)}; DELETE ${tierId};`)
        }
    })

    it("manages versioned Product drafts and publishes only the latest terms", async () => {
        const key = `catalog-test-${uniqueTestId(12)}`
        const draft: ProductDraftInput = {
            type: "test-item",
            key,
            name: "Catalog test product",
            price: 100,
            billing: { mode: "payment" },
            fulfillment: { label: "first" },
        }

        try {
            const first = await admin.fetch<Product>("/api/admin/products/create", {
                method: "POST",
                body: draft,
            })
            expect(first).toMatchObject({ type: "test-item", key, version: 1, status: "draft" })

            const publishedFirst = await admin.fetch<Product>(`/api/admin/products/${parseRecordId(first.id)?.id}/publish`, {
                method: "POST",
            })
            expect(publishedFirst.status).toBe("active")

            const second = await admin.fetch<Product>(`/api/admin/products/${parseRecordId(first.id)?.id}/version`, {
                method: "POST",
            })
            expect(second).toMatchObject({ key, version: 2, status: "draft", fulfillment: { label: "first" } })

            const updatedSecond = await admin.fetch<Product>(`/api/admin/products/${parseRecordId(second.id)?.id}/update`, {
                method: "POST",
                body: { ...draft, name: "Updated catalog product", price: 250, fulfillment: { label: "second" } },
            })
            expect(updatedSecond).toMatchObject({ key, version: 2, status: "draft", price: 250, fulfillment: { label: "second" } })

            const publishedSecond = await admin.fetch<Product>(`/api/admin/products/${parseRecordId(second.id)?.id}/publish`, {
                method: "POST",
            })
            expect(publishedSecond.status).toBe("active")

            const products = await admin.fetch<Product[]>("/api/admin/products")
            expect(products.find(product => product.id === first.id)?.status).toBe("archived")
            expect(products.find(product => product.id === second.id)?.status).toBe("active")

            const archived = await admin.fetch<Product>(`/api/admin/products/${parseRecordId(second.id)?.id}/archive`, {
                method: "POST",
            })
            expect(archived.status).toBe("archived")
        }
        finally {
            await admin.query(`DELETE product WHERE key = ${JSON.stringify(key)};`)
        }
    })

    testWithSettings("gates public token purchases and accepts only catalog offers", async ({ appSettings }) => {
        const tokenProductId = await getProductId("token-package-1")
        const membershipProductId = await getProductId("membership-basic-monthly")
        const disabledResponse = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: tokenProductId, quantity: 1 }] },
        })
        expectStatus(disabledResponse, 403)

        const disabledSubscriptionResponse = await admin.fetchRaw("/api/store/subscriptions/checkout", {
            method: "POST",
        })
        expectStatus(disabledSubscriptionResponse, 403)
        expectStatus(await fetch("/api/store/products"), 403)
        expectStatus(await fetch("/api/store/subscriptions"), 403)
        expectStatus(await admin.fetchRaw("/api/store/purchases", { method: "GET" }), 200)
        expectStatus(await admin.fetchRaw("/api/store/subscriptions/history", { method: "GET" }), 200)

        const enabledSettings = {
            ...appSettings.original,
            tokens: { enabled: true },
            payments: {
                ...appSettings.original.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                products: { enabled: true },
                subscriptions: { enabled: true },
            },
        }
        expectStatus(await appSettings.update(enabledSettings), 200)

        expectStatus(await appSettings.update({
            ...enabledSettings,
            payments: {
                ...enabledSettings.payments,
                checkout: { enabled: false },
            },
        }), 200)
        expectStatus(await fetch("/api/store/products"), 200, "catalog reads remain available with checkout disabled")
        expectStatus(await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: tokenProductId, quantity: 1 }] },
        }), 403, "checkout master switch blocks token purchases")
        expectStatus(await appSettings.update(enabledSettings), 200)

        for (const disabledCapability of ["store", "products"] as const) {
            const disabledSettings = {
                ...enabledSettings,
                payments: {
                    ...enabledSettings.payments,
                    [disabledCapability]: { enabled: false },
                },
            }
            expectStatus(await appSettings.update(disabledSettings), 200)
            expectStatus(await fetch("/api/store/products"), 403, `${disabledCapability} blocks token catalog`)
            expectStatus(await admin.fetchRaw("/api/store/checkout", {
                method: "POST",
                body: { items: [{ product: tokenProductId, quantity: 1 }] },
            }), 403, `${disabledCapability} blocks token checkout`)
        }
        expectStatus(await appSettings.update(enabledSettings), 200)
        await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")
        expectStatus(await fetch("/api/store/products"), 403, "token use blocks token catalog")
        expectStatus(await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: tokenProductId, quantity: 1 }] },
        }), 403, "token use blocks token checkout")
        expectStatus(await appSettings.update(enabledSettings), 200)

        for (const disabledCapability of ["store", "subscriptions"] as const) {
            const disabledSettings = {
                ...enabledSettings,
                payments: {
                    ...enabledSettings.payments,
                    [disabledCapability]: { enabled: false },
                },
            }
            expectStatus(await appSettings.update(disabledSettings), 200)
            expectStatus(await fetch("/api/store/subscriptions"), 403, `${disabledCapability} blocks membership catalog`)
            expectStatus(await admin.fetchRaw("/api/store/subscriptions/checkout", {
                method: "POST",
                body: { product: membershipProductId },
            }), 403, `${disabledCapability} blocks membership checkout`)
        }
        expectStatus(await appSettings.update(enabledSettings), 200)
        await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")
        expectStatus(await fetch("/api/store/subscriptions"), 200, "token use does not block membership catalog")
        expectStatus(await admin.fetchRaw("/api/store/subscriptions/checkout", {
            method: "POST",
            body: { product: membershipProductId },
        }), 400, "membership checkout reaches offer validation with token use disabled")
        expectStatus(await appSettings.update(enabledSettings), 200)

        const unsupportedOffer = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: "product:unknown_v1", quantity: 1 }] },
        })
        expectStatus(unsupportedOffer, 400)

        const clientPrice = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: tokenProductId, quantity: 1 }], price: 1 },
        })
        expectStatus(clientPrice, 400)

        const invalidQuantity = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: tokenProductId, quantity: 0 }] },
        })
        expectStatus(invalidQuantity, 400)

        const emptyItems = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [] },
        })
        expectStatus(emptyItems, 400)

        const history = await admin.fetchRaw("/api/store/purchases", { method: "GET" })
        expectStatus(history, 200)
        expect(Array.isArray(history._data)).toBe(true)
    })

    testWithSettings("lists the persisted token products when token sales are enabled", async ({ appSettings }) => {
        expectStatus(await appSettings.update({
            ...appSettings.original,
            tokens: { enabled: true },
            payments: {
                ...appSettings.original.payments,
                store: { enabled: true },
                products: { enabled: true },
            },
        }), 200)

        const response = await fetch("/api/store/products")
        expectStatus(response, 200)

        const catalog = await response.json() as ProductCatalog<TokenPackageOffer>
        expect(catalog.currency).toBe("cad")
        expect(catalog.offers).toEqual([])
    })

    testWithSettings("keeps seeded membership offers in draft until an administrator publishes one", async ({ appSettings }) => {
        expectStatus(await appSettings.update({
            ...appSettings.original,
            tokens: { enabled: true },
            payments: {
                ...appSettings.original.payments,
                store: { enabled: true },
                subscriptions: { enabled: true },
            },
        }), 200)

        const membershipId = await getProductId("membership-basic-monthly")
        const response = await fetch("/api/store/subscriptions")
        expectStatus(response, 200)

        const catalog = await response.json() as ProductCatalog<MembershipOffer>
        expect(catalog.offers.some(offer => offer.id === membershipId)).toBe(false)
    })

})

describe("Purchase history and token fulfillment", () => {
    it("requires authentication before expiring a Checkout", async () => {
        expectStatus(await fetch("/api/store/purchases/open/expire", { method: "POST" }), 401)
    })

    testWithSettings("keeps purchase history scoped to its owner", async ({ temporaryAccounts }) => {
        const owner = await temporaryAccounts.create("PurchOwner", `Test${uniqueTestId(12)}!`)
        const other = await temporaryAccounts.create("OtherBuyer", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:purchaseOwner${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const ownerRecord = recordSql(owner.user.id)
        const tokenProductId = await getProductId("token-package-1")

        try {
            await admin.query(`
                CREATE ONLY ${checkoutId} SET
                    user = ${ownerRecord},
                    provider = {},
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(tokenProductId)},
                        status: "pending"
                    }],
                    status = "open",
                    currency = "cad";
            `)

            const ownerPurchases = await owner.fetch<Checkout[]>("/api/store/purchases")
            const otherPurchases = await other.fetch<Checkout[]>("/api/store/purchases")
            expect(ownerPurchases.some(purchase => purchase.id === checkoutId)).toBe(true)
            expect(otherPurchases.some(purchase => purchase.id === checkoutId)).toBe(false)
        }
        finally {
            await admin.query(`DELETE ${checkoutRecord};`)
        }
    })

    testWithSettings("allows admins to view all purchase logs", async ({ temporaryAccounts }) => {
        const owner = await temporaryAccounts.create("LogOwner", `Test${uniqueTestId(12)}!`)
        const other = await temporaryAccounts.create("OtherLogger", `Test${uniqueTestId(12)}!`)
        const ownerEventId = `paymentHistory:ownerLog${uniqueTestId(16)}`
        const otherEventId = `paymentHistory:otherLog${uniqueTestId(16)}`
        const ownerEventRecord = recordSql(ownerEventId)
        const otherEventRecord = recordSql(otherEventId)
        const ownerRecord = recordSql(owner.user.id)
        const otherRecord = recordSql(other.user.id)

        try {
            await admin.query(`
                CREATE ONLY ${ownerEventRecord} SET
                    actor = ${ownerRecord},
                    target = ${ownerRecord},
                    action = "test.purchase",
                    details = { marker: "owner" };
                CREATE ONLY ${otherEventRecord} SET
                    actor = ${otherRecord},
                    target = ${otherRecord},
                    action = "test.purchase",
                    details = { marker: "other" };
            `)

            expectStatus(await owner.fetchRaw("/api/store/purchases/logs"), 403)
            const logs = await admin.fetch<PaymentHistory[]>("/api/store/purchases/logs")
            expect(logs.map(log => log.id)).toContain(ownerEventId)
            expect(logs.map(log => log.id)).toContain(otherEventId)
            expect(logs.find(log => log.id === ownerEventId)?.actor?.id).toBe(owner.user.id)
            expect(logs.find(log => log.id === otherEventId)?.actor?.id).toBe(other.user.id)
        }
        finally {
            await admin.query(`
                DELETE ${ownerEventRecord};
                DELETE ${otherEventRecord};
            `)
        }
    })

    testWithSettings("retries deferred token credits when token use is disabled", async ({ temporaryAccounts, appSettings }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("TokenTest", `Test${uniqueTestId(12)}!`)
        const tokenProductId = await getProductId("token-package-1")
        const checkoutId = `checkout:tokenRetry${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        let tokenUseDisabled = false

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = ${tokenBalanceLimit};
                CREATE ONLY ${checkoutId} SET
                    user = ${userRecord},
                    provider = {},
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(tokenProductId)},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "pending"
                    }],
                    status = "complete",
                    currency = "cad";
            `)

            const [[checkout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            if (!checkout) throw new Error("Test checkout was not created.")

            tokenUseDisabled = true
            await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")
            await ProductManager.fulfillTokenCheckout(checkout)

            const [deferredBeforeRetry] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM paymentHistory
                WHERE target = ${checkoutRecord} AND order = 0 AND action = "tokens.deferred"
            `)
            expect(deferredBeforeRetry).toHaveLength(1)

            await admin.query(`UPDATE ${userRecord} SET tokens = ${tokenBalanceLimit - 1024};`)
            await PaymentService.retryPendingTokenCredits()

            const [[accountAfterPendingRetry]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user
                WHERE id = ${userRecord}
                LIMIT 1
            `)
            const [[checkoutAfterPendingRetry]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            expect(accountAfterPendingRetry?.tokens).toBe(tokenBalanceLimit)
            expect(checkoutAfterPendingRetry?.items[0]?.status).toBe("fulfilled")

            await ProductManager.fulfillTokenCheckout(checkout)

            const [[accountAfterRetry]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user
                WHERE id = ${userRecord}
                LIMIT 1
            `)
            const [[checkoutAfterRetry]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            const [purchaseEvents] = await admin.query<{ id: string, action: string }[][]>(`
                SELECT id, action FROM paymentHistory
                WHERE target = ${checkoutRecord} AND order = 0
            `)

            expect(accountAfterRetry?.tokens).toBe(tokenBalanceLimit)
            expect(checkoutAfterRetry?.items[0]?.status).toBe("fulfilled")
            expect(purchaseEvents?.filter(event => event.action === "tokens.deferred")).toHaveLength(1)
            expect(purchaseEvents?.filter(event => event.action === "tokens.credited")).toHaveLength(1)
        }
        finally {
            try {
                await admin.query(`
                    DELETE paymentHistory WHERE target = ${checkoutRecord};
                    DELETE ${checkoutId};
                `)
            }
            finally {
                if (tokenUseDisabled) {
                    expectStatus(await admin.fetchRaw("/api/admin/settings/default/update", {
                        method: "POST",
                        body: appSettings.original,
                    }), 200, "restore app settings")
                }
            }
        }
    })

})

describe("Provider-originated payment adjustments", () => {
    testWithSettings("requires debit evidence for debited provider adjustments", async () => {
        const checkoutId = `checkout:adjustmentSchema${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const sessionId = `cs_test_${uniqueTestId(12)}`
        const subscriptionRecord = recordSql(`subscription:adjustmentSchema${uniqueTestId(12)}`)
        const otherSubscriptionRecord = recordSql(`subscription:adjustmentSchemaOther${uniqueTestId(12)}`)
        const invoiceRecord = recordSql(`subscriptionInvoice:adjustmentSchema${uniqueTestId(12)}`)
        const otherInvoiceRecord = recordSql(`subscriptionInvoice:adjustmentSchemaOther${uniqueTestId(12)}`)
        const invalidAdjustments = [
            {
                id: `paymentAdjustment:missingDebitAt${uniqueTestId(12)}`,
                fields: `kind = "provider_adjustment", target = ${checkoutRecord}, status = "debited", resolution = "automatic_debit"`,
            },
            {
                id: `paymentAdjustment:missingResolution${uniqueTestId(12)}`,
                fields: `kind = "provider_adjustment", target = ${checkoutRecord}, status = "debited", debitAppliedAt = time::now()`,
            },
            {
                id: `paymentAdjustment:providerTarget${uniqueTestId(12)}`,
                fields: `kind = "provider_adjustment", target = ${subscriptionRecord}, status = "review", reason = "dispute"`,
            },
            {
                id: `paymentAdjustment:refundTarget${uniqueTestId(12)}`,
                fields: `kind = "voluntary_refund", target = ${subscriptionRecord}, status = "pending"`,
            },
            {
                id: `paymentAdjustment:cancellationTarget${uniqueTestId(12)}`,
                fields: `kind = "membership_cancellation", target = ${checkoutRecord}, status = "pending", cancelAtPeriodEnd = true`,
            },
            {
                id: `paymentAdjustment:immediateCancellationWithoutInvoice${uniqueTestId(12)}`,
                fields: `kind = "membership_cancellation", target = ${subscriptionRecord}, status = "pending", cancelAtPeriodEnd = false`,
            },
            {
                id: `paymentAdjustment:cancellationMismatchedInvoice${uniqueTestId(12)}`,
                fields: `kind = "membership_cancellation", target = ${subscriptionRecord}, status = "pending", cancelAtPeriodEnd = true, refundInvoice = ${otherInvoiceRecord}`,
            },
            {
                id: `paymentAdjustment:voluntaryRefundInvoiceLink${uniqueTestId(12)}`,
                fields: `kind = "voluntary_refund", target = ${invoiceRecord}, status = "pending", refundInvoice = ${invoiceRecord}`,
            },
            {
                id: `paymentAdjustment:providerCanceled${uniqueTestId(12)}`,
                fields: `kind = "provider_adjustment", target = ${checkoutRecord}, status = "canceled"`,
            },
            {
                id: `paymentAdjustment:refundDebited${uniqueTestId(12)}`,
                fields: `kind = "voluntary_refund", target = ${checkoutRecord}, status = "debited"`,
            },
            {
                id: `paymentAdjustment:missingCancellationFlag${uniqueTestId(12)}`,
                fields: `kind = "membership_cancellation", target = ${subscriptionRecord}, status = "pending"`,
            },
            {
                id: `paymentAdjustment:providerCancellationFlag${uniqueTestId(12)}`,
                fields: `kind = "provider_adjustment", target = ${checkoutRecord}, status = "review", cancelAtPeriodEnd = true`,
            },
            {
                id: `paymentAdjustment:providerResource${uniqueTestId(12)}`,
                fields: `kind = "provider_adjustment", target = ${checkoutRecord}, status = "review", providerResourceId = "re_test_invalid"`,
            },
        ]
        const invalidRecordIds = invalidAdjustments.map(({ id }) => recordSql(id)).join(", ")

        try {
            await admin.query(`
                CREATE ONLY ${checkoutRecord} SET
                    user = ${recordSql(admin.user.id)},
                    provider = { sessionId: ${JSON.stringify(sessionId)} },
                    mode = "payment",
                    items = [{ name: "Schema check", price: 0, quantity: 1 }],
                    status = "complete",
                    currency = "cad";
                CREATE ONLY ${invoiceRecord} SET
                    subscription = ${subscriptionRecord},
                    provider = { invoiceId: ${JSON.stringify(`in_schema_${uniqueTestId(12)}`)} },
                    status = "paid",
                    amount = 100,
                    currency = "cad";
                CREATE ONLY ${otherInvoiceRecord} SET
                    subscription = ${otherSubscriptionRecord},
                    provider = { invoiceId: ${JSON.stringify(`in_schema_other_${uniqueTestId(12)}`)} },
                    status = "paid",
                    amount = 100,
                    currency = "cad";
            `)

            for (const adjustment of invalidAdjustments) {
                await expect(admin.query(`
                    CREATE ONLY ${recordSql(adjustment.id)} SET
                        ${adjustment.fields};
                `)).rejects.toThrow()
            }
        }
        finally {
            await admin.query(`
                DELETE paymentAdjustment WHERE id IN [${invalidRecordIds}]
                    OR target = ${checkoutRecord};
                DELETE ONLY ${invoiceRecord};
                DELETE ONLY ${otherInvoiceRecord};
                DELETE ONLY ${checkoutRecord};
            `)
        }
    })

    testWithSettings("debits credited tokens and cancels pending items on a full provider refund", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("RefundTokens", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:refundTokens${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const sessionId = `cs_test_${uniqueTestId(12)}`
        const event = {
            id: `evt_refund_${uniqueTestId(12)}`,
            type: "v1.refund.created",
        }
        const resource: PaymentAdjustmentResource = {
            type: "payment_adjustment",
            kind: "refund",
            id: `re_test_${uniqueTestId(12)}`,
            status: "succeeded",
            amount: 1500,
            currency: "cad",
            providerSessionId: sessionId,
            chargeAmount: 1500,
            refundedAmount: 1500,
            fullRefund: true,
        }
        const firstProduct = await getProductId("token-package-1")
        const secondProduct = await getProductId("token-package-2")

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 1024;
                CREATE ONLY ${checkoutRecord} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(sessionId)} },
                    mode = "payment",
                    items = [
                        {
                            name: "1,024 tokens",
                            price: 500,
                            quantity: 1,
                            product: ${recordSql(firstProduct)},
                            type: "tokens",
                            fulfillment: { tokens: 1024 },
                            status: "fulfilled"
                        },
                        {
                            name: "2,048 tokens",
                            price: 1000,
                            quantity: 1,
                            product: ${recordSql(secondProduct)},
                            type: "tokens",
                            fulfillment: { tokens: 2048 },
                            status: "pending"
                        }
                    ],
                    status = "complete",
                    currency = "cad";
            `)
            const [[checkout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            if (!checkout) throw new Error("Refund test Checkout was not created.")

            const confirmation: PaymentConfirmation = {
                event,
                action: { type: "payment.adjustment" },
                providerSessionId: sessionId,
                resource,
            }
            await new PaymentEventManager().recordPaymentEvent(confirmation, checkoutId)
            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            await refunds.recordCheckoutAdjustment(checkoutId, event, resource)
            await refunds.recordCheckoutAdjustment(checkoutId, event, resource)
            await ProductManager.fulfillTokenCheckout(checkout)

            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[updatedCheckout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            const [[adjustment]] = await admin.query<{ id: string, status: string, resolution: string, events: string[] }[][]>(`
                SELECT id, status, resolution, events
                FROM paymentAdjustment
                WHERE target = ${checkoutRecord}
                LIMIT 1
            `)

            expect(wallet?.tokens).toBe(0)
            expect(updatedCheckout?.items.map(item => item.status)).toEqual(["fulfilled", "canceled"])
            expect(adjustment).toMatchObject({ status: "debited", resolution: "automatic_debit" })
            expect(adjustment?.events).toHaveLength(1)
            const [adjustmentHistory] = await admin.query<{ action: string, details: { tokens?: number } }[][]>(`
                SELECT action, details
                FROM paymentHistory
                WHERE target = ${recordSql(adjustment!.id)}
            `)
            expect(adjustmentHistory?.map(entry => entry.action)).toEqual(["payment.adjustment.debited"])
            expect(adjustmentHistory?.[0]?.details.tokens).toBe(1024)
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE paymentEvent WHERE checkout = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("pauses pending token credits while a provider adjustment awaits review", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("ReviewTokens", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:reviewTokens${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const sessionId = `cs_test_${uniqueTestId(12)}`
        const event = {
            id: `evt_partial_refund_${uniqueTestId(12)}`,
            type: "v1.refund.created",
        }
        const resource: PaymentAdjustmentResource = {
            type: "payment_adjustment",
            kind: "refund",
            id: `re_partial_${uniqueTestId(12)}`,
            status: "succeeded",
            amount: 250,
            currency: "cad",
            providerSessionId: sessionId,
            chargeAmount: 500,
            refundedAmount: 250,
            fullRefund: false,
        }
        const productId = await getProductId("token-package-1")

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 0;
                CREATE ONLY ${checkoutRecord} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(sessionId)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(productId)},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "pending"
                    }],
                    status = "complete",
                    currency = "cad";
            `)
            const [[checkout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            if (!checkout) throw new Error("Review test Checkout was not created.")

            const confirmation: PaymentConfirmation = {
                event,
                action: { type: "payment.adjustment" },
                providerSessionId: sessionId,
                resource,
            }
            await new PaymentEventManager().recordPaymentEvent(confirmation, checkoutId)
            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            await refunds.recordCheckoutAdjustment(checkoutId, event, resource)
            await ProductManager.fulfillTokenCheckout(checkout)

            const [[walletDuringReview]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[review]] = await admin.query<{ id: string, status: string, reason: string }[][]>(`
                SELECT id, status, reason
                FROM paymentAdjustment
                WHERE target = ${checkoutRecord}
                LIMIT 1
            `)
            const [[checkoutDuringReview]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            expect(walletDuringReview?.tokens).toBe(0)
            expect(checkoutDuringReview?.items[0]?.status).toBe("pending")
            expect(review).toMatchObject({ status: "review", reason: "partial_refund" })

            await refunds.resolveWithoutTokenDebit(review!.id, admin.user.id)
            await ProductManager.fulfillTokenCheckout(checkout)

            const [[walletAfterResolution]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[resolved]] = await admin.query<{ status: string, resolution: string }[][]>(`
                SELECT status, resolution
                FROM paymentAdjustment
                WHERE id = ${recordSql(review!.id)}
                LIMIT 1
            `)
            expect(walletAfterResolution?.tokens).toBe(1024)
            expect(resolved).toEqual({ status: "resolved", resolution: "admin_no_debit" })
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE paymentEvent WHERE checkout = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("reconciles an out-of-order membership invoice refund into admin review", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("InvAdjust", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:invoiceAdjustment${uniqueTestId(16)}`
        const invoiceId = `in_test_adjustment_${uniqueTestId(12)}`
        const subscriptionId = `sub_test_adjustment_${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const periodStart = 1_893_456_000
        const periodEnd = 1_896_134_400
        const paymentManager = new CheckoutManager()
        const paymentService = PaymentService.fromRuntimeConfig(paymentProviderConfig)
        const invoiceEventId = `evt_invoice_paid_${uniqueTestId(12)}`
        const adjustmentEvent = {
            id: `evt_invoice_refund_${uniqueTestId(12)}`,
            type: "v1.refund.created",
        }
        const adjustmentResource: PaymentAdjustmentResource = {
            type: "payment_adjustment",
            kind: "refund",
            id: `re_invoice_refund_${uniqueTestId(12)}`,
            status: "succeeded",
            amount: 500,
            currency: "cad",
            invoiceId,
            chargeAmount: 500,
            refundedAmount: 500,
            fullRefund: true,
        }

        try {
            await admin.query(`UPDATE ${userRecord} SET tokens = 0;`)
            const checkout = await createMembershipCheckout(account.user.id, checkoutId, "month")
            const checkoutSessionId = checkout.provider.sessionId
            if (!checkoutSessionId) throw new Error("Invoice adjustment test checkout has no provider session.")
            const checkoutConfirmation: PaymentConfirmation = {
                event: { id: `evt_invoice_checkout_${uniqueTestId(12)}`, type: "v1.checkout.session.completed" },
                status: "complete",
                resource: {
                    type: "checkout_session",
                    id: checkoutSessionId,
                    mode: "subscription",
                    status: "complete",
                    paid: true,
                    amountTotal: 500,
                    currency: "cad",
                    checkoutId,
                    subscriptionId,
                },
                providerSessionId: checkout.provider.sessionId,
            }
            await paymentManager.completeCheckout(checkoutConfirmation, checkout)
            const checkoutLinks = await paymentService.processSubscriptionConfirmation(checkoutConfirmation, checkout)
            if (!checkoutLinks?.subscriptionId) throw new Error("Subscription checkout event was not linked to its subscription.")
            await new PaymentEventManager().linkEventRecords(checkoutConfirmation.event.id, checkoutLinks)
            const [[checkoutEvent]] = await admin.query<{ subscription?: string }[][]>(`
                SELECT subscription
                FROM paymentEvent
                WHERE event.id = ${JSON.stringify(checkoutConfirmation.event.id)}
                LIMIT 1
            `)
            expect(checkoutEvent?.subscription).toBe(checkoutLinks.subscriptionId)

            const adjustmentConfirmation: PaymentConfirmation = {
                event: adjustmentEvent,
                action: { type: "payment.adjustment" },
                resource: adjustmentResource,
            }
            await new PaymentEventManager().recordPaymentEvent(adjustmentConfirmation)
            await paymentService.processProviderConfirmation(adjustmentConfirmation)
            const [[missingInvoice]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            expect(missingInvoice).toBeUndefined()

            const invoiceConfirmation = makeInvoiceConfirmation({
                checkoutId,
                eventId: invoiceEventId,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 100,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId,
            })
            invoiceConfirmation.event.time = undefined
            await new PaymentEventManager().recordPaymentEvent(invoiceConfirmation)
            const invoiceLinks = await paymentService.processSubscriptionConfirmation(invoiceConfirmation)
            if (!invoiceLinks?.subscriptionId || !invoiceLinks.invoiceId) {
                throw new Error("Invoice event was not linked to its subscription and invoice.")
            }
            await new PaymentEventManager().linkEventRecords(invoiceConfirmation.event.id, invoiceLinks)
            const [[invoiceEvent]] = await admin.query<{ subscription?: string, invoice?: string }[][]>(`
                SELECT subscription, invoice
                FROM paymentEvent
                WHERE event.id = ${JSON.stringify(invoiceConfirmation.event.id)}
                LIMIT 1
            `)
            expect(invoiceEvent).toEqual({
                subscription: invoiceLinks.subscriptionId,
                invoice: invoiceLinks.invoiceId,
            })
            const [[invoice]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            if (!invoice) throw new Error("Invoice adjustment test invoice was not created.")

            await admin.query(`UPDATE ${userRecord} SET tokens = 512;`)
            await paymentService.reconcileProviderInvoice(invoiceId)
            await paymentService.reconcileProviderInvoice(invoiceId)
            const [[adjustmentEventRecord]] = await admin.query<{ invoice?: string }[][]>(`
                SELECT invoice
                FROM paymentEvent
                WHERE event.id = ${JSON.stringify(adjustmentEvent.id)}
                LIMIT 1
            `)
            expect(adjustmentEventRecord?.invoice).toBe(invoice.id)

            const reviews = await admin.fetch<ProviderAdjustmentReview[]>("/api/admin/payments/adjustments")
            const [[adjustment]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM paymentAdjustment
                WHERE target = ${recordSql(invoice.id)}
                AND status = "review"
                LIMIT 1
            `)
            const review = reviews.find(item => item.id === adjustment?.id)
            expect(review).toMatchObject({
                targetType: "subscriptionInvoice",
                creditedTokens: 1024,
                reason: "insufficient_balance",
            })
            expect(review).not.toHaveProperty("target")
            expect(review).not.toHaveProperty("eventIds")
            if (!review) throw new Error("Out-of-order invoice refund was not added to admin review.")
            const adjustmentId = extractId(review.id)
            if (!adjustmentId) throw new Error("Invoice adjustment has an invalid record ID.")

            await admin.query(`UPDATE ${userRecord} SET tokens = 1024;`)
            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${adjustmentId}/debit`, { method: "POST" }), 204)
            await paymentService.reconcileProviderInvoice(invoiceId)
            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[subscription]] = await admin.query<{ status: string }[][]>(`
                SELECT status FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            const [[debitedAdjustment]] = await admin.query<{ status: string, resolution: string }[][]>(`
                SELECT status, resolution
                FROM paymentAdjustment
                WHERE target = ${recordSql(invoice.id)}
                LIMIT 1
            `)
            expect(wallet?.tokens).toBe(0)
            expect(subscription?.status).toBe("active")
            expect(debitedAdjustment).toEqual({ status: "debited", resolution: "admin_debit" })
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM subscription WHERE checkout = ${checkoutRecord})
                    OR target IN (
                        SELECT VALUE id FROM subscriptionInvoice
                        WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                    )
                    OR target IN (
                        SELECT VALUE id FROM subscriptionBenefit
                        WHERE invoice IN (
                            SELECT VALUE id FROM subscriptionInvoice
                            WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                        )
                    )
                    OR target IN (
                        SELECT VALUE id FROM paymentAdjustment
                        WHERE target IN (
                            SELECT VALUE id FROM subscriptionInvoice
                            WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                        )
                    );
                DELETE paymentAdjustment WHERE target IN (
                    SELECT VALUE id FROM subscriptionInvoice
                    WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                );
                DELETE paymentEvent WHERE checkout = ${checkoutRecord}
                    OR resource.invoiceId = ${JSON.stringify(invoiceId)}
                    OR event.id = ${JSON.stringify(invoiceEventId)};
                DELETE subscriptionBenefit WHERE invoice IN (
                    SELECT VALUE id FROM subscriptionInvoice
                    WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                );
                DELETE subscriptionInvoice WHERE provider.invoiceId = ${JSON.stringify(invoiceId)};
                DELETE subscription WHERE checkout = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("authorizes and audits admin payment adjustment decisions", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("AdjReview", `Test${uniqueTestId(12)}!`)
        const debitCheckoutId = `checkout:adminDebit${uniqueTestId(16)}`
        const resolveCheckoutId = `checkout:adminResolve${uniqueTestId(16)}`
        const checkoutIds = [debitCheckoutId, resolveCheckoutId]
        const checkoutRecords = checkoutIds.map(recordSql)
        const checkoutSql = checkoutRecords.join(", ")
        const userRecord = recordSql(account.user.id)
        const productId = await getProductId("token-package-1")
        const adjustments = new RefundManager(paymentProviderConfig.payments.currency)
        const debitSessionId = `cs_test_${uniqueTestId(12)}`
        const partialEvent = {
            id: `evt_admin_partial_${uniqueTestId(12)}`,
            type: "v1.refund.updated",
        }
        const partialResource: PaymentAdjustmentResource = {
            type: "payment_adjustment",
            kind: "refund",
            id: `re_admin_partial_${uniqueTestId(12)}`,
            status: "succeeded",
            amount: 250,
            currency: "cad",
            providerSessionId: debitSessionId,
            chargeAmount: 500,
            refundedAmount: 250,
            fullRefund: false,
        }
        const resolveSessionId = `cs_test_${uniqueTestId(12)}`
        const disputeEvent = {
            id: `evt_admin_dispute_${uniqueTestId(12)}`,
            type: "v1.charge.dispute.created",
        }
        const disputeResource: PaymentAdjustmentResource = {
            type: "payment_adjustment",
            kind: "dispute",
            id: `dp_admin_${uniqueTestId(12)}`,
            status: "open",
            amount: 500,
            currency: "cad",
            providerSessionId: resolveSessionId,
        }
        const disputeConfirmation: PaymentConfirmation = {
            event: disputeEvent,
            action: { type: "payment.adjustment" },
            providerSessionId: resolveSessionId,
            resource: disputeResource,
        }
        const fullRefundEvent = {
            id: `evt_admin_full_refund_${uniqueTestId(12)}`,
            type: "v1.refund.updated",
        }
        const fullRefundResource: PaymentAdjustmentResource = {
            type: "payment_adjustment",
            kind: "refund",
            id: `re_admin_full_${uniqueTestId(12)}`,
            status: "succeeded",
            amount: 500,
            currency: "cad",
            providerSessionId: resolveSessionId,
            chargeAmount: 500,
            refundedAmount: 500,
            fullRefund: true,
        }
        const fullRefundConfirmation: PaymentConfirmation = {
            event: fullRefundEvent,
            action: { type: "payment.adjustment" },
            providerSessionId: resolveSessionId,
            resource: fullRefundResource,
        }

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 0;
                CREATE ONLY ${recordSql(debitCheckoutId)} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(debitSessionId)} },
                    mode = "payment",
                    items = [
                        {
                            name: "1,024 tokens",
                            price: 500,
                            quantity: 1,
                            product: ${recordSql(productId)},
                            type: "tokens",
                            fulfillment: { tokens: 1024 },
                            status: "fulfilled"
                        },
                        {
                            name: "2,048 tokens",
                            price: 1000,
                            quantity: 1,
                            product: ${recordSql(productId)},
                            type: "tokens",
                            fulfillment: { tokens: 2048 },
                            status: "pending"
                        }
                    ],
                    status = "complete",
                    currency = "cad";
            `)
            await new PaymentEventManager().recordPaymentEvent({
                event: partialEvent,
                action: { type: "payment.adjustment" },
                providerSessionId: debitSessionId,
                resource: partialResource,
            }, debitCheckoutId)
            await adjustments.recordCheckoutAdjustment(debitCheckoutId, partialEvent, partialResource)

            const reviews = await admin.fetch<ProviderAdjustmentReview[]>("/api/admin/payments/adjustments")
            const [[debitAdjustment]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM paymentAdjustment
                WHERE target = ${recordSql(debitCheckoutId)}
                AND status = "review"
                LIMIT 1
            `)
            const debitReview = reviews.find(review => review.id === debitAdjustment?.id)
            expect(debitReview).toMatchObject({
                creditedTokens: 1024,
                reason: "partial_refund",
            })
            expect(debitReview).not.toHaveProperty("pendingTokens")
            if (!debitReview) throw new Error("Admin debit review was not listed.")
            const debitAdjustmentId = extractId(debitReview.id)
            if (!debitAdjustmentId) throw new Error("Admin debit adjustment has an invalid record ID.")

            expectStatus(await fetch("/api/admin/payments/adjustments"), 401)
            expectStatus(await account.fetchRaw("/api/admin/payments/adjustments"), 403)
            expectStatus(await account.fetchRaw(`/api/admin/payments/adjustments/${debitAdjustmentId}/debit`, { method: "POST" }), 403)
            expectStatus(await fetch(`/api/admin/payments/adjustments/${debitAdjustmentId}/resolve`, { method: "POST" }), 401)

            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${debitAdjustmentId}/debit`, { method: "POST" }), 409)
            const [[walletBeforeDebit]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[checkoutBeforeDebit]] = await admin.query<{ items: Checkout["items"] }[][]>(`
                SELECT items FROM checkout WHERE id = ${recordSql(debitCheckoutId)} LIMIT 1
            `)
            expect(walletBeforeDebit?.tokens).toBe(0)
            expect(checkoutBeforeDebit?.items.map(item => item.status)).toEqual(["fulfilled", "pending"])

            await admin.query(`UPDATE ${userRecord} SET tokens = 1024;`)
            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${debitAdjustmentId}/debit`, { method: "POST" }), 204)
            const [[walletAfterDebit]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[checkoutAfterDebit]] = await admin.query<{ items: Checkout["items"] }[][]>(`
                SELECT items FROM checkout WHERE id = ${recordSql(debitCheckoutId)} LIMIT 1
            `)
            const [[debitedAdjustment]] = await admin.query<{ status: string, resolution: string }[][]>(`
                SELECT status, resolution
                FROM paymentAdjustment
                WHERE target = ${recordSql(debitCheckoutId)}
                LIMIT 1
            `)
            expect(walletAfterDebit?.tokens).toBe(0)
            expect(checkoutAfterDebit?.items.map(item => item.status)).toEqual(["fulfilled", "canceled"])
            expect(debitedAdjustment).toEqual({ status: "debited", resolution: "admin_debit" })
            const [debitHistory] = await admin.query<{ action: string, details: { tokens?: number } }[][]>(`
                SELECT action, details
                FROM paymentHistory
                WHERE target IN [${recordSql(debitCheckoutId)}, ${recordSql(debitReview.id)}]
            `)
            expect(debitHistory?.map(entry => entry.action).sort()).toEqual([
                "payment.adjustment.debited",
                "tokens.canceled",
            ])
            expect(debitHistory?.find(entry => entry.action === "payment.adjustment.debited")?.details.tokens).toBe(1024)
            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${debitAdjustmentId}/debit`, { method: "POST" }), 409)

            await admin.query(`
                UPDATE ${userRecord} SET tokens = 512;
                CREATE ONLY ${recordSql(resolveCheckoutId)} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(resolveSessionId)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(productId)},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    currency = "cad";
            `)
            await new PaymentEventManager().recordPaymentEvent(disputeConfirmation, resolveCheckoutId)
            const [[resolveCheckout]] = await admin.query<Checkout[][]>(`
                    SELECT id, user, provider, mode, items, status, total, currency,
                        expiresAt, completedAt, createdAt, updatedAt
                    FROM checkout
                    WHERE id = ${recordSql(resolveCheckoutId)}
                    LIMIT 1
            `)
            if (!resolveCheckout) throw new Error("Admin dispute test checkout was not created.")
            await PaymentService.fromRuntimeConfig(paymentProviderConfig)
                    .processProviderConfirmation(disputeConfirmation, resolveCheckout)

            const updatedReviews = await admin.fetch<ProviderAdjustmentReview[]>("/api/admin/payments/adjustments")
            const [[resolveAdjustment]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM paymentAdjustment
                WHERE target = ${recordSql(resolveCheckoutId)}
                AND status = "review"
                LIMIT 1
            `)
            const resolveReview = updatedReviews.find(review => review.id === resolveAdjustment?.id)
            expect(resolveReview).toMatchObject({ kind: "dispute", creditedTokens: 1024 })
            expect(resolveReview).not.toHaveProperty("target")
            if (!resolveReview) throw new Error("Admin no-debit review was not listed.")
            const resolveAdjustmentId = extractId(resolveReview.id)
            if (!resolveAdjustmentId) throw new Error("Admin no-debit adjustment has an invalid record ID.")

            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${resolveAdjustmentId}/resolve`, { method: "POST" }), 204)
            const [[walletAfterResolution]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[resolvedAdjustment]] = await admin.query<{ status: string, resolution: string }[][]>(`
                SELECT status, resolution
                FROM paymentAdjustment
                WHERE target = ${recordSql(resolveCheckoutId)}
                LIMIT 1
            `)
            expect(walletAfterResolution?.tokens).toBe(512)
            expect(resolvedAdjustment).toEqual({ status: "resolved", resolution: "admin_no_debit" })
            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${resolveAdjustmentId}/resolve`, { method: "POST" }), 409)
            const [resolutionHistory] = await admin.query<{ action: string, details: { resolution?: string } }[][]>(`
                SELECT action, details
                FROM paymentHistory
                WHERE target = ${recordSql(resolveReview.id)}
            `)
            expect(resolutionHistory?.map(entry => entry.action)).toEqual(["payment.adjustment.resolved"])
            expect(resolutionHistory?.[0]?.details.resolution).toBe("admin_no_debit")

            await admin.query(`UPDATE ${userRecord} SET tokens = 1024;`)
            await new PaymentEventManager().recordPaymentEvent(fullRefundConfirmation, resolveCheckoutId)
            await PaymentService.fromRuntimeConfig(paymentProviderConfig)
                .processProviderConfirmation(fullRefundConfirmation, resolveCheckout)
            const [[walletAfterProviderRefund]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[reprocessedAdjustment]] = await admin.query<{
                status: string
                resolution: string
                debitAppliedAt: unknown
                events: unknown[]
            }[][]>(`
                SELECT status, resolution, debitAppliedAt, events
                FROM paymentAdjustment
                WHERE target = ${recordSql(resolveCheckoutId)}
                LIMIT 1
            `)
            expect(walletAfterProviderRefund?.tokens).toBe(0)
            expect(reprocessedAdjustment).toMatchObject({
                status: "debited",
                resolution: "automatic_debit",
            })
            expect(reprocessedAdjustment?.debitAppliedAt).toBeTruthy()
            expect(reprocessedAdjustment?.events).toHaveLength(2)
            const [reprocessedHistory] = await admin.query<{ action: string }[][]>(`
                SELECT action
                FROM paymentHistory
                WHERE target = ${recordSql(resolveReview.id)}
            `)
            expect(reprocessedHistory?.map(entry => entry.action).sort()).toEqual([
                "payment.adjustment.debited",
                "payment.adjustment.resolved",
            ])
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${recordSql(debitCheckoutId)}
                    OR target = ${recordSql(resolveCheckoutId)}
                    OR target IN (
                        SELECT VALUE id FROM paymentAdjustment
                        WHERE target = ${recordSql(debitCheckoutId)}
                            OR target = ${recordSql(resolveCheckoutId)}
                    );
                DELETE paymentAdjustment WHERE target = ${recordSql(debitCheckoutId)}
                    OR target = ${recordSql(resolveCheckoutId)};
                DELETE paymentEvent WHERE checkout = ${recordSql(debitCheckoutId)}
                    OR checkout = ${recordSql(resolveCheckoutId)};
                DELETE checkout WHERE id IN [${checkoutSql}];
            `)
        }
    })

})

describe("Checkout and membership lifecycle", () => {
    testWithSettings("records checkout lifecycle transitions once", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("ChkAudit", `Test${uniqueTestId(12)}!`)
        const checkoutIds = [
            `checkout:auditComplete${uniqueTestId(12)}`,
            `checkout:auditExpired${uniqueTestId(12)}`,
            `checkout:auditLocalExpiry${uniqueTestId(12)}`,
            `checkout:auditFailed${uniqueTestId(12)}`,
        ]
        const checkoutRecords = checkoutIds.map(recordSql)
        const checkoutSql = checkoutRecords.join(", ")
        const manager = new CheckoutManager()

        try {
            const [completeCheckout, webhookExpiredCheckout, localExpiredCheckout, failedCheckout] = checkoutIds
            if (!completeCheckout || !webhookExpiredCheckout || !localExpiredCheckout || !failedCheckout) {
                throw new Error("Checkout audit test records were not initialized.")
            }
            await createAuditCheckout(account.user.id, completeCheckout)
            await createAuditCheckout(account.user.id, failedCheckout)

            const completionSessionId = `cs_test_${uniqueTestId(12)}`
            await manager.openCheckout(completeCheckout, completionSessionId)
            const completion = makeCheckoutConfirmation({
                checkoutId: completeCheckout,
                eventId: `evt_checkout_complete_${uniqueTestId(12)}`,
                eventType: "v1.checkout.session.completed",
                sessionId: completionSessionId,
                status: "complete",
            })
            await manager.completeCheckout(completion, { id: completeCheckout, mode: "payment" })
            await manager.completeCheckout({
                ...completion,
                event: { ...completion.event, id: `evt_checkout_complete_replay_${uniqueTestId(12)}` },
            }, { id: completeCheckout, mode: "payment" })

            const expirySessionId = `cs_test_${uniqueTestId(12)}`
            await createMembershipCheckout(account.user.id, webhookExpiredCheckout, "month")
            await manager.openCheckout(webhookExpiredCheckout, expirySessionId)
            const expiration = makeCheckoutConfirmation({
                checkoutId: webhookExpiredCheckout,
                eventId: `evt_checkout_expired_${uniqueTestId(12)}`,
                eventType: "v1.checkout.session.expired",
                sessionId: expirySessionId,
                status: "expired",
            })
            await manager.expireCheckout(expiration, webhookExpiredCheckout)
            await manager.expireCheckout({
                ...expiration,
                event: { ...expiration.event, id: `evt_checkout_expired_replay_${uniqueTestId(12)}` },
            }, webhookExpiredCheckout)

            await createMembershipCheckout(account.user.id, localExpiredCheckout, "month")
            await manager.openCheckout(localExpiredCheckout, `cs_test_${uniqueTestId(12)}`)
            await manager.markCheckoutExpired(localExpiredCheckout)
            await manager.markCheckoutExpired(localExpiredCheckout)

            await manager.failCheckout(failedCheckout)
            await manager.failCheckout(failedCheckout)

            const [events] = await admin.query<{ target: string, action: string }[][]>(`
                SELECT target, action FROM paymentHistory
                WHERE target IN [${checkoutSql}]
            `)
            expect(events?.filter(event => event.target === completeCheckout).map(event => event.action).sort()).toEqual([
                "checkout.completed",
                "checkout.opened",
            ])
            expect(events?.filter(event => event.target === webhookExpiredCheckout).map(event => event.action)).toEqual([
                "checkout.expired",
            ])
            expect(events?.filter(event => event.target === localExpiredCheckout).map(event => event.action)).toEqual([
                "checkout.expired",
            ])
            expect(events?.filter(event => event.target === failedCheckout).map(event => event.action)).toEqual([
                "checkout.failed",
            ])
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target IN [${checkoutSql}];
                DELETE paymentEvent WHERE checkout IN [${checkoutSql}];
                DELETE checkout WHERE id IN [${checkoutSql}];
            `)
        }
    })

    testWithSettings("records a paid membership invoice once after a failed attempt when token use is disabled", async ({ temporaryAccounts, appSettings }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("MemInvoice", `Test${uniqueTestId(12)}!`)
        const otherAccount = await temporaryAccounts.create("MemOwner", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:memberInvoice${uniqueTestId(16)}`
        const invoiceId = `in_test_membership_${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const otherCheckoutId = `checkout:memberOwner${uniqueTestId(16)}`
        const otherCheckoutRecord = recordSql(otherCheckoutId)
        const userRecord = recordSql(account.user.id)
        const profileId = extractId(account.user.id)
        if (!profileId) throw new Error("Membership test account has an invalid user ID.")
        const profilePath = `/api/user/${profileId}`
        const subscriptionId = `sub_test_${uniqueTestId(12)}`
        const periodStart = 1_893_456_000
        const periodEnd = 1_896_134_400
        const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
        const notification = vi.spyOn(NotificationManager, "send").mockResolvedValue()
        onTestFinished(() => notification.mockRestore())
        const paymentManager = new CheckoutManager()
        const refundAdjustmentId = `paymentAdjustment:membershipRefund${uniqueTestId(12)}`
        const cancellationAdjustmentId = `paymentAdjustment:membershipCancellation${uniqueTestId(12)}`
        const historyInvoiceIds = Array.from({ length: 50 }, () => `subscriptionInvoice:historyInvoice${uniqueTestId(12)}`)
        let tokenUseDisabled = false

        try {
            const checkout = await createMembershipCheckout(account.user.id, checkoutId, "month")
            const checkoutSessionId = checkout.provider.sessionId
            if (!checkoutSessionId) throw new Error("Membership test checkout has no provider session.")
            const checkoutConfirmation: PaymentConfirmation = {
                event: { id: `evt_checkout_${uniqueTestId(12)}`, type: "v1.checkout.session.completed" },
                status: "complete",
                resource: {
                    type: "checkout_session",
                    id: checkoutSessionId,
                    mode: "subscription",
                    status: "complete",
                    paid: true,
                    amountTotal: 500,
                    currency: "cad",
                    checkoutId,
                    subscriptionId,
                },
                providerSessionId: checkoutSessionId,
            }
            await paymentManager.completeCheckout(checkoutConfirmation, checkout)
            await paymentManager.completeCheckout({
                ...checkoutConfirmation,
                event: { ...checkoutConfirmation.event, id: `evt_checkout_replay_${uniqueTestId(12)}` },
            }, checkout)
            await service.processSubscriptionConfirmation(checkoutConfirmation, checkout)

            await service.processSubscriptionConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_failed_${uniqueTestId(12)}`,
                eventType: "v1.invoice.payment_failed",
                invoiceId,
                periodStart,
                periodEnd,
                status: "failed",
                subscriptionId,
            }))

            const [[beforePaid]] = await admin.query<{ status: string, startsAt?: string, expiresAt?: string }[][]>(`
                SELECT status, startsAt, expiresAt
                FROM subscription
                WHERE checkout = ${checkoutRecord}
                LIMIT 1
            `)
            const [[failedInvoice]] = await admin.query<{ status: string }[][]>(`
                SELECT status FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            expect(beforePaid?.status).toBe("pending")
            expect(beforePaid?.startsAt).toBeUndefined()
            expect(beforePaid?.expiresAt).toBeUndefined()
            expect(failedInvoice?.status).toBe("failed")
            const accountBeforePaid = await account.fetch<User>("/api/profile/authenticate")
            if (!accountBeforePaid) throw new Error("Membership test account was not found.")

            tokenUseDisabled = true
            await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")
            await service.processSubscriptionConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_paid_${uniqueTestId(12)}`,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 100,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId,
            }))
            await service.processSubscriptionConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_paid_duplicate_${uniqueTestId(12)}`,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 100,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId,
            }))
            await service.processSubscriptionConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_failed_late_${uniqueTestId(12)}`,
                eventType: "v1.invoice.payment_failed",
                invoiceId,
                periodStart,
                periodEnd,
                status: "failed",
                subscriptionId,
            }))

            const [[subscription]] = await admin.query<{ status: string, startsAt: string, expiresAt: string }[][]>(`
                SELECT status, startsAt, expiresAt
                FROM subscription
                WHERE checkout = ${checkoutRecord}
                LIMIT 1
            `)
            const [[invoice]] = await admin.query<{ id: string, status: string, periodStart: string, periodEnd: string, paidAt: string }[][]>(`
                SELECT id, status, periodStart, periodEnd, paidAt
                FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            if (!invoice) throw new Error("Membership invoice was not created.")
            const [[localSubscription]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            if (!localSubscription) throw new Error("Membership subscription was not created.")
            const [[benefit]] = await admin.query<{ id: string, status: string, details: { tokens: number, interval: string, reason?: string } }[][]>(`
                SELECT id, status, details
                FROM subscriptionBenefit
                WHERE invoice = ${recordSql(invoice.id)}
                AND type = "token_stipend"
                LIMIT 1
            `)
            if (!benefit) throw new Error("Membership stipend benefit was not created.")
            const accountAfterPaid = await account.fetch<User>("/api/profile/authenticate")
            const [purchaseEvents] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory
                WHERE target = ${recordSql(benefit.id)}
            `)
            const [checkoutAudit] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory WHERE target = ${checkoutRecord}
            `)
            const [subscriptionAudit] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory WHERE target = ${recordSql(localSubscription.id)}
            `)
            const [invoiceAudit] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory WHERE target = ${recordSql(invoice.id)}
            `)

            expect(subscription?.status).toBe("active")
            expect(subscription?.startsAt).toContain("2030-01-01")
            expect(subscription?.expiresAt).toContain("2030-02-01")
            expect(invoice?.status).toBe("paid")
            expect(invoice?.periodStart).toContain("2030-01-01")
            expect(invoice?.periodEnd).toContain("2030-02-01")
            expect(invoice?.paidAt).toContain("2030-01-01")
            expect(benefit).toMatchObject({
                status: "skipped",
                details: { tokens: 1_024, interval: "month", reason: "token_use_disabled" },
            })
            expect(accountAfterPaid?.tokens).toBe(accountBeforePaid.tokens)
            expect(purchaseEvents?.map(event => event.action)).toEqual(["membership.stipend.skipped"])
            expect(notification).toHaveBeenCalledTimes(1)
            expect(notification).toHaveBeenCalledWith(expect.objectContaining({
                recipient: account.user.id,
                title: "Membership token stipend skipped",
                message: expect.stringContaining("token use is disabled"),
            }))
            expect(checkoutAudit?.map(event => event.action)).toEqual(["checkout.completed"])
            expect(subscriptionAudit?.map(event => event.action).sort()).toEqual([
                "membership.created",
                "membership.period.updated",
                "membership.status.changed",
            ])
            expect(invoiceAudit?.map(event => event.action).sort()).toEqual([
                "membership.invoice.failed",
                "membership.invoice.paid",
            ])

            const otherCheckout = await createMembershipCheckout(otherAccount.user.id, otherCheckoutId, "month")
            await service.processSubscriptionConfirmation({
                event: { id: `evt_other_checkout_${uniqueTestId(12)}`, type: "v1.checkout.session.completed" },
                status: "complete",
                resource: {
                    type: "checkout_session",
                    id: otherCheckout.provider.sessionId!,
                    mode: "subscription",
                    status: "complete",
                    paid: true,
                    amountTotal: 500,
                    currency: "cad",
                    checkoutId: otherCheckoutId,
                    subscriptionId: `sub_test_${uniqueTestId(12)}`,
                },
            }, otherCheckout)

            await admin.query(`
                CREATE ONLY ${recordSql(refundAdjustmentId)} SET
                    kind = "voluntary_refund",
                    target = ${recordSql(invoice.id)},
                    status = "pending";
                CREATE ONLY ${recordSql(cancellationAdjustmentId)} SET
                    kind = "membership_cancellation",
                    target = ${recordSql(localSubscription.id)},
                    refundInvoice = ${recordSql(invoice.id)},
                    cancelAtPeriodEnd = false,
                    status = "pending";
            `)

            const historyInvoices = historyInvoiceIds.map((id, index) => {
                const periodStart = 1_893_456_000 - (index + 1) * 3_600
                return `CREATE ONLY ${recordSql(id)} SET
                    subscription = ${recordSql(localSubscription.id)},
                    provider = { invoiceId: ${JSON.stringify(`in_test_membership_history_${uniqueTestId(12)}`)} },
                    status = "failed",
                    amount = 500,
                    currency = "cad",
                    periodStart = time::from_unix(${periodStart}),
                    periodEnd = time::from_unix(${periodStart + 2_678_400});`
            })
            await admin.query(historyInvoices.join("\n"))

            const membershipHistory = await account.fetch<MembershipHistoryItem[]>("/api/store/subscriptions/history")
            expect(membershipHistory).toHaveLength(1)
            expect(membershipHistory[0]?.invoices).toHaveLength(51)
            expect(membershipHistory[0]).toMatchObject({
                id: localSubscription.id,
                status: "active",
                adjustments: [{ kind: "membership_cancellation", status: "pending" }],
                currency: "cad",
                offer: {
                    name: "Basic",
                    interval: "month",
                },
            })
            const currentMembership = await account.fetch<MembershipHistoryItem | null>("/api/profile/membership")
            expect(currentMembership?.invoices).toHaveLength(51)
            expect(currentMembership).toMatchObject({
                id: localSubscription.id,
                status: "active",
            })
            expect(membershipHistory[0]?.latestInvoiceId).toBe(invoice.id)
            expect(currentMembership?.latestInvoiceId).toBe(invoice.id)
            const paidInvoice = membershipHistory[0]?.invoices.find(({ id }) => id === invoice.id)
            expect(paidInvoice).toMatchObject({
                status: "paid",
                amount: 500,
                currency: "cad",
                adjustments: [{ kind: "voluntary_refund", status: "pending" }],
            })
            expect(paidInvoice).not.toHaveProperty("periodStart")
            expect(paidInvoice).not.toHaveProperty("benefits")
            expectStatus(await fetch("/api/store/subscriptions/history"), 401, "unauthenticated membership history")
            expectStatus(await fetch("/api/profile/membership"), 401, "unauthenticated profile membership")

            const publicProfileResponse = await fetch(profilePath)
            const publicProfile = await publicProfileResponse.json() as UserProfileView
            expect(publicProfile).toMatchObject({ visible: true, membership: { status: "active" } })

            await admin.query(`UPDATE userSettings SET privacy.profile = "private" WHERE user = ${userRecord};`)
            const privateProfileResponse = await fetch(profilePath)
            const privateProfile = await privateProfileResponse.json() as UserProfileView
            expect(privateProfile.visible).toBe(false)
            expect(privateProfile.membership).toBeUndefined()

            const ownerProfile = await account.fetch<UserProfileView>(profilePath)
            expect(ownerProfile).toMatchObject({ visible: true, membership: { status: "active" } })

            await admin.query(`
                UPDATE userSettings SET privacy.profile = "public" WHERE user = ${userRecord};
                UPDATE ${recordSql(localSubscription.id)} SET expiresAt = time::from_unix(0);
            `)
            const expiredMembershipProfileResponse = await fetch(profilePath)
            const expiredMembershipProfile = await expiredMembershipProfileResponse.json() as UserProfileView
            expect(expiredMembershipProfile.membership).toBeUndefined()

            await admin.query(`UPDATE ${recordSql(benefit.id)} SET details = { tokens: 236, interval: "month" };`)
            await expect(service.processSubscriptionConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_paid_invalid_benefit_${uniqueTestId(12)}`,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 100,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId,
            }))).rejects.toMatchObject({
                statusCode: 409,
                statusMessage: "The existing membership stipend has invalid details and requires review.",
            })
            const accountAfterInvalidReplay = await account.fetch<User>("/api/profile/authenticate")
            expect(accountAfterInvalidReplay?.tokens).toBe(accountBeforePaid.tokens)
        }
        finally {
            try {
                await admin.query(`
                    DELETE paymentHistory WHERE target = ${checkoutRecord}
                        OR target IN (SELECT VALUE id FROM subscription WHERE checkout = ${checkoutRecord})
                        OR target IN (
                            SELECT VALUE id FROM subscriptionInvoice
                            WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                        )
                        OR target IN (
                            SELECT VALUE id FROM subscriptionBenefit
                            WHERE invoice IN (
                                SELECT VALUE id FROM subscriptionInvoice
                                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                            )
                        );
                    DELETE paymentHistory WHERE target = ${otherCheckoutRecord}
                        OR target IN (SELECT VALUE id FROM subscription WHERE checkout = ${otherCheckoutRecord});
                    DELETE paymentAdjustment WHERE id IN [
                        ${recordSql(refundAdjustmentId)},
                        ${recordSql(cancellationAdjustmentId)}
                    ];
                    DELETE subscriptionInvoice WHERE id IN [${historyInvoiceIds.map(recordSql).join(",")}];
                    DELETE paymentEvent WHERE checkout = ${checkoutRecord};
                    DELETE subscriptionBenefit WHERE invoice IN (
                        SELECT VALUE id FROM subscriptionInvoice
                        WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                    );
                    DELETE subscriptionInvoice WHERE provider.invoiceId = ${JSON.stringify(invoiceId)};
                    DELETE subscription WHERE checkout = ${checkoutRecord};
                    DELETE subscription WHERE checkout = ${otherCheckoutRecord};
                    DELETE ${otherCheckoutRecord};
                    DELETE ${checkoutRecord};
                `)
            }
            finally {
                if (tokenUseDisabled) {
                    expectStatus(await admin.fetchRaw("/api/admin/settings/default/update", {
                        method: "POST",
                        body: appSettings.original,
                    }), 200, "restore app settings")
                }
            }
        }
    })

    testWithSettings("skips capped stipends, transitions overdue subscriptions, and honors provider cancellation", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("MemberCap", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:memberCap${uniqueTestId(16)}`
        const invoiceId = `in_test_member_cap_${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const subscriptionId = `sub_test_${uniqueTestId(12)}`
        const notification = vi.spyOn(NotificationManager, "send").mockResolvedValue()
        const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
        const periodStart = 1_893_456_000
        const periodEnd = 1_896_134_400

        try {
            await admin.query(`UPDATE ${userRecord} SET tokens = ${tokenBalanceLimit - 1};`)
            const checkout = await createMembershipCheckout(account.user.id, checkoutId, "month")
            await service.processSubscriptionConfirmation({
                event: { id: `evt_checkout_${uniqueTestId(12)}`, type: "v1.checkout.session.completed" },
                status: "complete",
                resource: {
                    type: "checkout_session",
                    id: "cs_test_membership",
                    mode: "subscription",
                    status: "complete",
                    paid: true,
                    amountTotal: 500,
                    currency: "cad",
                    checkoutId,
                    subscriptionId,
                },
            }, checkout)
            const paidInvoice = makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_cap_paid_${uniqueTestId(12)}`,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 100,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId,
            })
            await service.processSubscriptionConfirmation(paidInvoice)
            await service.processSubscriptionConfirmation({
                ...paidInvoice,
                event: { ...paidInvoice.event, id: `evt_cap_duplicate_${uniqueTestId(12)}` },
            })

            const [[invoice]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            if (!invoice) throw new Error("Membership invoice was not created.")
            const [[benefit]] = await admin.query<{ id: string, status: string, details: { reason: string } }[][]>(`
                SELECT id, status, details FROM subscriptionBenefit
                WHERE invoice = ${recordSql(invoice.id)}
                AND type = "token_stipend"
                LIMIT 1
            `)
            if (!benefit) throw new Error("Membership stipend benefit was not created.")
            const [[accountAfterPaid]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [purchaseEvents] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory
                WHERE target = ${recordSql(benefit.id)}
            `)
            expect(benefit).toMatchObject({ status: "skipped", details: { reason: "wallet_capacity" } })
            expect(accountAfterPaid?.tokens).toBe(tokenBalanceLimit - 1)
            expect(purchaseEvents?.map(event => event.action)).toEqual(["membership.stipend.skipped"])
            expect(notification).toHaveBeenCalledTimes(1)
            expect(notification).toHaveBeenCalledWith(expect.objectContaining({
                recipient: account.user.id,
                title: "Membership token stipend skipped",
            }))

            await admin.query(`
                UPDATE subscription SET
                    status = "active",
                    expiresAt = time::from_unix(1577836800),
                    cancelAtExpiry = false
                WHERE checkout = ${checkoutRecord};
            `)
            await PaymentService.cleanupExpiredSubscriptions()
            await PaymentService.cleanupExpiredSubscriptions()
            const [[subscriptionAfterOverdue]] = await admin.query<{ status: string }[][]>(`
                SELECT status FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            expect(subscriptionAfterOverdue?.status).toBe("overdue")

            await admin.query(`
                UPDATE subscription SET status = "active", cancelAtExpiry = false
                WHERE checkout = ${checkoutRecord};
            `)
            const cancellationScheduled: PaymentConfirmation = {
                event: {
                    id: `evt_subscription_scheduled_${uniqueTestId(12)}`,
                    type: "v1.customer.subscription.updated",
                },
                action: { type: "subscription.changed" },
                resource: {
                    type: "subscription",
                    id: subscriptionId,
                    checkoutId,
                    cancelAtPeriodEnd: true,
                },
            }
            await service.processSubscriptionConfirmation(cancellationScheduled)
            await service.processSubscriptionConfirmation({
                ...cancellationScheduled,
                event: { ...cancellationScheduled.event, id: `evt_subscription_scheduled_replay_${uniqueTestId(12)}` },
            })
            await PaymentService.cleanupExpiredSubscriptions()
            const [[subscriptionAfterScheduledCancel]] = await admin.query<{ status: string }[][]>(`
                SELECT status FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            expect(subscriptionAfterScheduledCancel?.status).toBe("active")

            const canceledAt = "2030-02-01T00:00:00.000Z"
            await service.processSubscriptionConfirmation({
                event: {
                    id: `evt_subscription_deleted_${uniqueTestId(12)}`,
                    type: "v1.customer.subscription.deleted",
                    time: canceledAt,
                },
                action: { type: "subscription.ended", occurredAt: new Date(canceledAt) },
                resource: {
                    type: "subscription",
                    id: subscriptionId,
                    checkoutId,
                    cancelAtPeriodEnd: true,
                },
            })
            const [[subscriptionAfterProviderCancel]] = await admin.query<{ status: string, canceledAt: string }[][]>(`
                SELECT status, canceledAt FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            expect(subscriptionAfterProviderCancel?.status).toBe("canceled")
            expect(subscriptionAfterProviderCancel?.canceledAt).toContain("2030-02-01")

            const [[localSubscription]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            if (!localSubscription) throw new Error("Membership test subscription was not created.")
            const [membershipAudit] = await admin.query<{
                action: string
                details: { from?: string, to?: string }
            }[][]>(`
                SELECT action, details FROM paymentHistory
                WHERE target = ${recordSql(localSubscription.id)}
            `)
            const statusChanges = membershipAudit?.filter(event => event.action === "membership.status.changed") ?? []
            expect(statusChanges).toHaveLength(3)
            expect(statusChanges.map(event => event.details)).toEqual(expect.arrayContaining([
                expect.objectContaining({ from: "pending", to: "active" }),
                expect.objectContaining({ from: "active", to: "overdue" }),
                expect.objectContaining({ from: "active", to: "canceled" }),
            ]))
            expect(membershipAudit?.filter(event => event.action === "membership.cancellation.scheduled")).toHaveLength(1)

            await admin.query(`UPDATE ${recordSql(benefit.id)} SET details = { tokens: 1_024, interval: "month", reason: "invalid" };`)
            await expect(service.processSubscriptionConfirmation({
                ...paidInvoice,
                event: { ...paidInvoice.event, id: `evt_cap_invalid_benefit_${uniqueTestId(12)}` },
            })).rejects.toMatchObject({
                statusCode: 409,
                statusMessage: "The existing membership stipend has invalid details and requires review.",
            })
            const [[accountAfterInvalidReplay]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            expect(accountAfterInvalidReplay?.tokens).toBe(tokenBalanceLimit - 1)
            expect(notification).toHaveBeenCalledTimes(1)
        }
        finally {
            notification.mockRestore()
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM subscription WHERE checkout = ${checkoutRecord})
                    OR target IN (
                        SELECT VALUE id FROM subscriptionInvoice
                        WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                    )
                    OR target IN (
                        SELECT VALUE id FROM subscriptionBenefit
                        WHERE invoice IN (
                            SELECT VALUE id FROM subscriptionInvoice
                            WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                        )
                    );
                DELETE subscriptionBenefit WHERE invoice IN (
                    SELECT VALUE id FROM subscriptionInvoice
                    WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                );
                DELETE subscriptionInvoice WHERE provider.invoiceId = ${JSON.stringify(invoiceId)};
                DELETE subscription WHERE checkout = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })

})

describe("Store checkout route validation", () => {
    it("rejects unsupported methods on the public checkout route", async () => {
        const response = await admin.fetchRaw("/api/store/checkout", {
            method: "DELETE",
            body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }] },
        })
        expectStatus(response, 405)
    })

    testWithSettings("keeps store recovery available when checkout is disabled and validates checkout IDs", async ({ appSettings }) => {
        const disabledSettings = {
            ...appSettings.original,
            payments: {
                ...appSettings.original.payments,
                checkout: { enabled: false },
            },
        }
        expectStatus(await appSettings.update(disabledSettings), 200)

        for (const action of ["resume", "retry"]) {
            const response = await admin.fetchRaw(`/api/store/purchases/${action}`, {
                method: "POST",
                body: { checkoutId: "user:not-a-checkout" },
            })
            expectStatus(response, 400)
        }
    })

})

describe("Application-initiated membership cancellations", () => {
    testWithSettings("schedules cancellation at period end without refunding regardless of wallet balance", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("CancelRace", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:cancelWalletRace${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const invoiceId = `in_test_cancel_wallet_race_${uniqueTestId(12)}`
        const providerSubscriptionId = `sub_test_${uniqueTestId(12)}`
        const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
        const periodStart = Math.floor(Date.now() / 1_000) - 60
        const periodEnd = periodStart + 30 * 24 * 60 * 60
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
            .mockResolvedValue({ providerSubscriptionId, cancelAtPeriodEnd: true })
        const reserveRefund = vi.spyOn(RefundManager.prototype, "reserveRefund")
        onTestFinished(() => {
            cancelSubscription.mockRestore()
            reserveRefund.mockRestore()
        })

        try {
            const checkout = await createMembershipCheckout(account.user.id, checkoutId, "month")
            await service.processSubscriptionConfirmation({
                event: { id: `evt_cancel_checkout_${uniqueTestId(12)}`, type: "v1.checkout.session.completed" },
                status: "complete",
                resource: {
                    type: "checkout_session",
                    id: checkout.provider.sessionId,
                    mode: "subscription",
                    status: "complete",
                    paid: true,
                    amountTotal: 500,
                    currency: "cad",
                    checkoutId,
                    subscriptionId: providerSubscriptionId,
                },
            }, checkout)
            await service.processSubscriptionConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_cancel_invoice_${uniqueTestId(12)}`,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 30,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId: providerSubscriptionId,
            }))

            const [[invoice]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            if (!invoice) throw new Error("The paid membership invoice was not created.")
            const [[benefit]] = await admin.query<{ details: { tokens: number } }[][]>(`
                SELECT details FROM subscriptionBenefit
                WHERE invoice = ${recordSql(invoice.id)}
                AND type = "token_stipend"
                AND status = "applied"
                LIMIT 1
            `)
            if (!benefit) throw new Error("The membership stipend was not created.")
            await admin.query(`UPDATE ${userRecord} SET tokens = 0;`)

            const [[subscription]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscription
                WHERE checkout = ${checkoutRecord}
                LIMIT 1
            `)
            if (!subscription) throw new Error("The membership subscription was not created.")

            const cancellation = await service.cancelMembership(subscription.id, account.user.id)

            expect(cancellation).toMatchObject({
                status: "completed",
                cancelAtPeriodEnd: true,
                reservedTokens: 0,
            })
            expect(cancellation.refundTargetId).toBeUndefined()
            expect(cancelSubscription).toHaveBeenCalledWith({
                providerSubscriptionId,
                cancelAtPeriodEnd: true,
                operationId: cancellation.id,
            })
            expect(reserveRefund).not.toHaveBeenCalled()

            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription WHERE id = ${recordSql(subscription.id)} LIMIT 1
            `)
            const [[storedCancellation]] = await admin.query<{ status: string, cancelAtPeriodEnd: boolean }[][]>(`
                SELECT status, cancelAtPeriodEnd
                FROM paymentAdjustment
                WHERE id = ${recordSql(cancellation.id)}
                LIMIT 1
            `)
            const [refundOperations] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM paymentAdjustment
                WHERE target = ${recordSql(invoice.id)}
                AND kind = "voluntary_refund"
            `)
            expect(wallet?.tokens).toBe(0)
            expect(membership).toEqual({ status: "active", cancelAtExpiry: true })
            expect(storedCancellation).toEqual({ status: "completed", cancelAtPeriodEnd: true })
            expect(refundOperations).toHaveLength(0)
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM subscription WHERE checkout = ${checkoutRecord})
                    OR target IN (
                        SELECT VALUE id FROM subscriptionInvoice
                        WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                    )
                    OR target IN (
                        SELECT VALUE id FROM paymentAdjustment
                        WHERE target IN (SELECT VALUE id FROM subscription WHERE checkout = ${checkoutRecord})
                        OR target IN (
                            SELECT VALUE id FROM subscriptionInvoice
                            WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                        )
                    )
                    OR target IN (
                        SELECT VALUE id FROM subscriptionBenefit
                        WHERE invoice IN (
                            SELECT VALUE id FROM subscriptionInvoice
                            WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                        )
                    );
                DELETE paymentAdjustment WHERE target IN (
                    SELECT VALUE id FROM subscription WHERE checkout = ${checkoutRecord}
                ) OR target IN (
                    SELECT VALUE id FROM subscriptionInvoice
                    WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                );
                DELETE subscriptionBenefit WHERE invoice IN (
                    SELECT VALUE id FROM subscriptionInvoice
                    WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                );
                DELETE subscriptionInvoice WHERE provider.invoiceId = ${JSON.stringify(invoiceId)};
                DELETE subscription WHERE checkout = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("exposes a definitive provider cancellation rejection to admin recovery", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("CancelReview", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
            .mockRejectedValue(new PaymentOperationError("Stripe definitively rejected the cancellation request.", "definitive"))
        onTestFinished(() => cancelSubscription.mockRestore())

        try {
            await expect(PaymentService.fromRuntimeConfig(paymentProviderConfig)
                .cancelMembership(fixture.subscriptionId, owner.user.id))
                .rejects.toMatchObject({ statusCode: 502 })

            const [[cancellation]] = await admin.query<{ id: string, status: string }[][]>(`
                SELECT id, status FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.subscriptionId)}
                AND kind = "membership_cancellation"
                LIMIT 1
            `)
            expect(cancellation?.status).toBe("review")

            const recoveryResponse = await admin.fetchRaw<PaymentRecovery[]>("/api/admin/payments/operations")
            expectStatus(recoveryResponse, 200)
            const recovery = recoveryResponse._data?.find(item => item.id === cancellation?.id)
            expect(recovery).toMatchObject({
                kind: "membership_cancellation",
                providerSubscriptionId: fixture.providerSubscriptionId,
                cancelAtPeriodEnd: true,
            })

            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription
                WHERE id = ${recordSql(fixture.subscriptionId)}
                LIMIT 1
            `)
            expect(membership).toEqual({ status: "active", cancelAtExpiry: false })
            expect(cancelSubscription).toHaveBeenCalledOnce()
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("moves a reviewed cancellation to period end when its invoice refund failed", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("CanRefFail", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const cancellationId = `paymentAdjustment:cancelRefundFail${uniqueTestId(12)}`
        const refundId = `paymentAdjustment:refundFailed${uniqueTestId(12)}`

        try {
            await admin.query(`
                CREATE ONLY ${recordSql(cancellationId)} SET
                    kind = "membership_cancellation",
                    target = ${recordSql(fixture.subscriptionId)},
                    refundInvoice = ${recordSql(fixture.invoiceId)},
                    events = [],
                    status = "review",
                    cancelAtPeriodEnd = false;
                CREATE ONLY ${recordSql(refundId)} SET
                    kind = "voluntary_refund",
                    target = ${recordSql(fixture.invoiceId)},
                    events = [],
                    status = "failed";
            `)

            const cancellations = new CancellationManager(paymentProviderConfig.payments.currency)
            await cancellations.schedulePeriodEndAfterRefundFailure(fixture.invoiceId, admin.user.id)

            const [[cancellation]] = await admin.query<{ cancelAtPeriodEnd: boolean }[][]>(`
                SELECT cancelAtPeriodEnd
                FROM paymentAdjustment
                WHERE id = ${recordSql(cancellationId)}
                LIMIT 1
            `)
            const [history] = await admin.query<{ action: string, details: Record<string, unknown> }[][]>(`
                SELECT action, details
                FROM paymentHistory
                WHERE target = ${recordSql(cancellationId)}
                AND action = "membership.cancellation.timing_adjusted"
            `)

            expect(cancellation?.cancelAtPeriodEnd).toBe(true)
            expect(history).toHaveLength(1)
            expect(history[0]?.details).toMatchObject({
                from: false,
                to: true,
                reason: "invoice_refund_not_succeeded",
            })
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })
})

describe("Stripe webhook validation", () => {
    it("rejects webhook requests without a Stripe signature", async () => {
        const response = await fetch("/api/webhooks/stripe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        })
        expectStatus(response, 400)
    })

    it("acknowledges a verified event replay without duplicating its payment event record", async () => {
        const eventId = `evt_${uniqueTestId(12)}`
        const payload = JSON.stringify({
            id: eventId,
            object: "v2.core.event",
            type: "v1.account.application.authorized",
            created: "2026-12-11T00:00:00.000Z",
            livemode: false,
        })
        const signature = new Stripe("sk_test_classicforum").webhooks.generateTestHeaderString({
            payload,
            secret: "whsec_classicforum_test",
        })
        const request = () => fetch("/api/webhooks/stripe", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Stripe-Signature": signature,
            },
            body: payload,
        })

        try {
            const firstResponse = await request()
            expectStatus(firstResponse, 200, "first signed webhook delivery")
            await expect(firstResponse.json()).resolves.toMatchObject({
                received: true,
                eventId,
                eventType: "v1.account.application.authorized",
                duplicate: false,
            })

            const replayResponse = await request()
            expectStatus(replayResponse, 200, "signed webhook replay")
            await expect(replayResponse.json()).resolves.toMatchObject({
                received: true,
                eventId,
                eventType: "v1.account.application.authorized",
                duplicate: true,
            })

            const [[storedEvent]] = await admin.query<{ count: number }[][]>(`
                SELECT count() AS count
                FROM paymentEvent
                WHERE event.id = ${JSON.stringify(eventId)}
                GROUP ALL
            `)
            expect(storedEvent?.count).toBe(1)
        }
        finally {
            await admin.query(`DELETE paymentEvent WHERE event.id = ${JSON.stringify(eventId)};`)
        }
    })
})

describe("Application-initiated payment adjustments", () => {
    it("rejects a null admin refund payload with the missing-target error", async () => {
        const response = await admin.fetchRaw("/api/admin/payments/refunds", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(null),
        })

        expectStatus(response, 400)
        expect(response._data).toMatchObject({ statusMessage: "A refund target is required." })
    })

    it("rejects undeclared admin refund fields", async () => {
        const response = await admin.fetchRaw("/api/admin/payments/refunds", {
            method: "POST",
            body: { target: "checkout:refundBodyCheck", extra: true },
        })

        expectStatus(response, 400)
        expect(response._data).toMatchObject({ message: "extra: is not an allowed field" })
    })

    it("rejects refund operations whose targets are not Checkout or invoice records", async () => {
        installTestDatabaseQueryBridge(admin)
        const subscriptionId = `subscription:invalidRefundTarget${uniqueTestId(12)}`
        await expect(new RefundManager(paymentProviderConfig.payments.currency)
            .reserveRefund(subscriptionId, "user:invalid_refund_target"))
            .rejects.toMatchObject({ statusCode: 400 })
    })

    testWithSettings("reserves credited tokens and flags a conflicting Refund resource without another wallet change", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("LocalRefund", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:localRefund${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const sessionId = `cs_test_local_${uniqueTestId(12)}`
        const productId = await getProductId("token-package-1")

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 1024;
                CREATE ONLY ${checkoutRecord} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(sessionId)} },
                    mode = "payment",
                    items = [
                        {
                            name: "1,024 tokens",
                            price: 500,
                            quantity: 1,
                            product: ${recordSql(productId)},
                            type: "tokens",
                            fulfillment: { tokens: 1024 },
                            status: "fulfilled"
                        },
                        {
                            name: "2,048 tokens",
                            price: 1000,
                            quantity: 1,
                            product: ${recordSql(productId)},
                            type: "tokens",
                            fulfillment: { tokens: 2048 },
                            status: "pending"
                        }
                    ],
                    status = "complete",
                    total = 1500,
                    currency = "cad",
                    completedAt = time::now();
            `)

            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            const operation = await refunds.reserveRefund(checkoutId, account.user.id)
            expect(operation).toMatchObject({
                kind: "voluntary_refund",
                status: "pending",
                reservedTokens: 1024,
                providerSessionId: sessionId,
            })

            const [[reservedWallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            expect(reservedWallet?.tokens).toBe(0)

            const refundResourceId = `re_test_local_${uniqueTestId(12)}`
            await refunds.recordRefundResult(operation.id, {
                providerResourceId: refundResourceId,
                status: "succeeded",
            })
            await refunds.recordRefundResult(operation.id, {
                providerResourceId: refundResourceId,
                status: "succeeded",
            })
            await refunds.recordRefundResult(operation.id, {
                providerResourceId: `re_test_conflict_${uniqueTestId(12)}`,
                status: "succeeded",
            })

            const [[finalWallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[checkout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout WHERE id = ${checkoutRecord} LIMIT 1
            `)
            const [[storedOperation]] = await admin.query<{ status: string, reason?: string, providerResourceId: string }[][]>(`
                SELECT status, reason, providerResourceId
                FROM paymentAdjustment
                WHERE id = ${recordSql(operation.id)}
                LIMIT 1
            `)
            const refundHistory = (await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory WHERE target = ${recordSql(operation.id)}
            `))[0] ?? []

            expect(finalWallet?.tokens).toBe(0)
            expect(checkout?.items.map(item => item.status)).toEqual(["fulfilled", "canceled"])
            expect(storedOperation).toMatchObject({
                status: "review",
                reason: "provider_conflict",
                providerResourceId: refundResourceId,
            })
            expect(refundHistory.filter(event => event.action === "payment.refund.completed")).toHaveLength(1)
            expect(refundHistory.filter(event => event.action === "payment.refund.provider_conflict")).toHaveLength(1)
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("replays failed Refund events without restoring tokens twice and holds a contradictory success", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("FailedRefund", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:failedRefund${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const eventIds = [
            `evt_refund_failed_${uniqueTestId(12)}`,
            `evt_refund_failed_duplicate_${uniqueTestId(12)}`,
            `evt_refund_conflict_${uniqueTestId(12)}`,
        ] as const

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 1024;
                CREATE ONLY ${checkoutRecord} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(`cs_test_${uniqueTestId(12)}`)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(await getProductId("token-package-1"))},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    total = 500,
                    currency = "cad",
                    completedAt = time::now();
                CREATE paymentEvent SET event = { id: ${JSON.stringify(eventIds[0])}, type: "v1.refund.updated" };
                CREATE paymentEvent SET event = { id: ${JSON.stringify(eventIds[1])}, type: "v1.refund.updated" };
                CREATE paymentEvent SET event = { id: ${JSON.stringify(eventIds[2])}, type: "v1.refund.updated" };
            `)

            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            const operation = await refunds.reserveRefund(checkoutId, account.user.id)
            const resourceId = `re_test_failed_${uniqueTestId(12)}`
            const failedResult = {
                providerResourceId: resourceId,
                status: "failed" as const,
                failureReason: "charge_for_pending_refund_disputed",
            }

            await refunds.recordRefundResult(operation.id, failedResult, eventIds[0])
            await refunds.recordRefundResult(operation.id, failedResult, eventIds[0])
            await refunds.recordRefundResult(operation.id, failedResult, eventIds[1])

            const [[afterFailure]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            expect(afterFailure?.tokens).toBe(1024)

            await refunds.recordRefundResult(operation.id, {
                providerResourceId: resourceId,
                status: "succeeded",
            }, eventIds[2])

            const [[afterConflict]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[storedOperation]] = await admin.query<{ status: string, reason?: string, events: string[] }[][]>(`
                SELECT status, reason, events
                FROM paymentAdjustment
                WHERE id = ${recordSql(operation.id)}
                LIMIT 1
            `)
            const history = (await admin.query<{ action: string, details: Record<string, unknown> }[][]>(`
                SELECT action, details FROM paymentHistory WHERE target = ${recordSql(operation.id)}
            `))[0] ?? []

            expect(afterConflict?.tokens).toBe(1024)
            expect(storedOperation).toMatchObject({
                status: "review",
                reason: "provider_conflict",
            })
            expect(storedOperation?.events).toHaveLength(3)
            expect(history.filter(event => event.action === "payment.refund.failed")).toHaveLength(1)
            expect(history.filter(event => event.action === "payment.refund.provider_conflict")).toHaveLength(1)
            expect(history.find(event => event.action === "payment.refund.failed")?.details).toMatchObject({
                failureReason: "charge_for_pending_refund_disputed",
                restoredTokens: 1024,
            })
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE paymentEvent WHERE event.id IN ${JSON.stringify(eventIds)};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("persists canceled Refund outcomes distinctly and restores reserved tokens once", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("CancelRef", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:canceledRefund${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const eventIds = [
            `evt_refund_canceled_${uniqueTestId(12)}`,
            `evt_refund_canceled_duplicate_${uniqueTestId(12)}`,
            `evt_refund_canceled_conflict_${uniqueTestId(12)}`,
        ] as const
        const resourceId = `re_test_canceled_${uniqueTestId(12)}`

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 1024;
                CREATE ONLY ${checkoutRecord} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(`cs_test_${uniqueTestId(12)}`)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(await getProductId("token-package-1"))},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    total = 500,
                    currency = "cad",
                    completedAt = time::now();
                CREATE paymentEvent SET event = { id: ${JSON.stringify(eventIds[0])}, type: "v1.refund.updated" };
                CREATE paymentEvent SET event = { id: ${JSON.stringify(eventIds[1])}, type: "v1.refund.updated" };
                CREATE paymentEvent SET event = { id: ${JSON.stringify(eventIds[2])}, type: "v1.refund.updated" };
            `)

            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            const operation = await refunds.reserveRefund(checkoutId, account.user.id)
            const canceledResult = { providerResourceId: resourceId, status: "canceled" as const }

            await refunds.recordRefundResult(operation.id, canceledResult, eventIds[0])
            await refunds.recordRefundResult(operation.id, canceledResult, eventIds[0])
            await refunds.recordRefundResult(operation.id, canceledResult, eventIds[1])

            const [[afterCanceledWallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[canceledOperation]] = await admin.query<{ status: string, events: string[] }[][]>(`
                SELECT status, events
                FROM paymentAdjustment
                WHERE id = ${recordSql(operation.id)}
                LIMIT 1
            `)
            const history = (await admin.query<{ action: string, details: Record<string, unknown> }[][]>(`
                SELECT action, details FROM paymentHistory WHERE target = ${recordSql(operation.id)}
            `))[0] ?? []

            expect(afterCanceledWallet?.tokens).toBe(1024)
            expect(canceledOperation).toMatchObject({ status: "canceled" })
            expect(canceledOperation?.events).toHaveLength(2)
            expect(history.filter(event => event.action === "payment.refund.canceled")).toHaveLength(1)
            expect(history.find(event => event.action === "payment.refund.canceled")?.details).toMatchObject({
                providerStatus: "canceled",
                restoredTokens: 1024,
            })

            await refunds.recordRefundResult(operation.id, {
                providerResourceId: resourceId,
                status: "succeeded",
            }, eventIds[2])

            const [[afterConflictWallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[conflictedOperation]] = await admin.query<{ status: string, reason?: string }[][]>(`
                SELECT status, reason
                FROM paymentAdjustment
                WHERE id = ${recordSql(operation.id)}
                LIMIT 1
            `)
            const finalHistory = (await admin.query<{ action: string }[][]>(`
                SELECT action FROM paymentHistory WHERE target = ${recordSql(operation.id)}
            `))[0] ?? []

            expect(afterConflictWallet?.tokens).toBe(1024)
            expect(conflictedOperation).toMatchObject({
                status: "review",
                reason: "provider_conflict",
            })
            expect(finalHistory.filter(event => event.action === "payment.refund.canceled")).toHaveLength(1)
            expect(finalHistory.filter(event => event.action === "payment.refund.provider_conflict")).toHaveLength(1)
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE paymentEvent WHERE event.id IN ${JSON.stringify(eventIds)};
                DELETE ${checkoutRecord};
            `)
        }
    })

    testWithSettings("reconciles an in-flight Refund before reviewing its correlated Checkout dispute", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("DispRefund", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:disputedRefund${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const sessionId = `cs_test_disputed_refund_${uniqueTestId(12)}`
        const eventId = `evt_disputed_refund_${uniqueTestId(12)}`
        const resourceId = `re_test_disputed_refund_${uniqueTestId(12)}`
        const productId = await getProductId("token-package-1")
        const reconcileRefund = vi.spyOn(StripePaymentProvider.prototype, "reconcileRefund").mockResolvedValue({
            providerResourceId: resourceId,
            status: "failed",
            failureReason: "charge_for_pending_refund_disputed",
        })
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        onTestFinished(() => {
            reconcileRefund.mockRestore()
            refundPayment.mockRestore()
        })

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 1024;
                CREATE ONLY ${checkoutRecord} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(sessionId)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(productId)},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    total = 500,
                    currency = "cad",
                    completedAt = time::now();
            `)
            const [[checkout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout
                WHERE id = ${checkoutRecord}
                LIMIT 1
            `)
            if (!checkout) throw new Error("Disputed refund Checkout was not created.")

            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            expect(await refunds.getUnresolvedRefundForTarget(checkoutId)).toBeUndefined()
            const operation = await refunds.reserveRefund(checkoutId, account.user.id)
            expect(checkout.provider.sessionId).toBe(sessionId)
            expect(operation.status).toBe("pending")
            expect(await refunds.getUnresolvedRefundForTarget(checkoutId)).toMatchObject({ id: operation.id })
            const confirmation: PaymentConfirmation = {
                event: { id: eventId, type: "v1.charge.dispute.created" },
                action: { type: "payment.adjustment" },
                resource: {
                    type: "payment_adjustment",
                    kind: "dispute",
                    id: `dp_test_disputed_refund_${uniqueTestId(12)}`,
                    status: "open",
                    amount: 500,
                    currency: "cad",
                    providerSessionId: sessionId,
                    reason: "product_not_received",
                },
            }
            await new PaymentEventManager().recordPaymentEvent(confirmation, checkoutId)
            await PaymentService.fromRuntimeConfig(paymentProviderConfig)
                .processProviderConfirmation(confirmation, checkout)

            expect(reconcileRefund).toHaveBeenCalledWith({
                operationId: operation.id,
                amount: 500,
                currency: "cad",
                providerSessionId: sessionId,
                providerResourceId: undefined,
            })
            expect(refundPayment).not.toHaveBeenCalled()

            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[storedOperation]] = await admin.query<{ status: string, providerResourceId: string, events: string[] }[][]>(`
                SELECT status, providerResourceId, events
                FROM paymentAdjustment
                WHERE id = ${recordSql(operation.id)}
                LIMIT 1
            `)
            const [[disputeReview]] = await admin.query<{ status: string, reason: string }[][]>(`
                SELECT status, reason
                FROM paymentAdjustment
                WHERE target = ${checkoutRecord}
                AND kind = "provider_adjustment"
                LIMIT 1
            `)
            const [[failureHistory]] = await admin.query<{ details: Record<string, unknown> }[][]>(`
                SELECT details
                FROM paymentHistory
                WHERE target = ${recordSql(operation.id)}
                AND action = "payment.refund.failed"
                LIMIT 1
            `)

            expect(wallet?.tokens).toBe(1024)
            expect(storedOperation).toMatchObject({
                status: "failed",
                providerResourceId: resourceId,
                events: [expect.any(String)],
            })
            expect(disputeReview).toEqual({ status: "review", reason: "dispute" })
            expect(failureHistory?.details).toMatchObject({
                failureReason: "charge_for_pending_refund_disputed",
                restoredTokens: 1024,
            })
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE paymentEvent WHERE event.id = ${JSON.stringify(eventId)};
                DELETE ${checkoutRecord};
            `)
        }
    })
})

describe("Member invoice refunds and local operation recovery", () => {
    testWithSettings("allows only the owner to refund the latest invoice of an active membership", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("InvoiceOwner", `Test${uniqueTestId(12)}!`)
        const other = await temporaryAccounts.create("InvoiceOther", `Test${uniqueTestId(12)}!`)
        const suffix = uniqueTestId(16)
        const fixture = await createDirectRefundMembership(owner.user.id, suffix)
        const userRecord = recordSql(owner.user.id)
        const providerSubscriptionId = fixture.providerSubscriptionId
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment").mockResolvedValue({
            providerResourceId: `re_test_direct_invoice_${suffix}`,
            status: "succeeded",
        })
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId,
            cancelAtPeriodEnd: false,
        })
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        try {
            const adjustmentService = PaymentService.fromRuntimeConfig(paymentProviderConfig)
            await expect(adjustmentService.refund(fixture.olderInvoiceId, owner.user.id))
                .rejects.toMatchObject({ statusCode: 409 })
            await admin.query(`UPDATE ${recordSql(fixture.subscriptionId)} SET status = "overdue";`)
            await expect(adjustmentService.refund(fixture.invoiceId, owner.user.id))
                .rejects.toMatchObject({ statusCode: 409 })
            await admin.query(`UPDATE ${recordSql(fixture.subscriptionId)} SET status = "active";`)

            await expect(adjustmentService.refund(fixture.invoiceId, other.user.id))
                .rejects.toMatchObject({ statusCode: 404 })
            expect(refundPayment).not.toHaveBeenCalled()

            const refund = await adjustmentService.refund(fixture.invoiceId, owner.user.id)
            expect(refund.status).toBe("completed")
            await adjustmentService.refund(fixture.invoiceId, owner.user.id)
            expect(refundPayment).toHaveBeenCalledTimes(1)
            expect(refundPayment.mock.calls[0]?.[0]).toMatchObject({
                amount: 500,
                currency: "cad",
                providerInvoiceId: fixture.providerInvoiceId,
            })
            expect(cancelSubscription).toHaveBeenCalledTimes(1)
            expect(cancelSubscription).toHaveBeenCalledWith({
                providerSubscriptionId,
                cancelAtPeriodEnd: false,
                operationId: expect.any(String),
            })

            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[operation]] = await admin.query<{ status: string, providerResourceId: string }[][]>(`
                SELECT status, providerResourceId
                FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.invoiceId)}
                AND kind = "voluntary_refund"
                LIMIT 1
            `)
            const [[subscription]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription
                WHERE id = ${recordSql(fixture.subscriptionId)}
                LIMIT 1
            `)
            const [[checkout]] = await admin.query<{ reservation?: string | null }[][]>(`
                SELECT reservation FROM checkout WHERE id = ${recordSql(fixture.checkoutId)} LIMIT 1
            `)
            const [[cancellation]] = await admin.query<{ id: string, status: string, cancelAtPeriodEnd: boolean }[][]>(`
                SELECT id, status, cancelAtPeriodEnd FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.subscriptionId)}
                AND kind = "membership_cancellation"
                LIMIT 1
            `)
            expect(wallet?.tokens).toBe(0)
            expect(operation).toMatchObject({
                status: "completed",
                providerResourceId: `re_test_direct_invoice_${suffix}`,
            })
            expect(subscription).toEqual({ status: "canceled", cancelAtExpiry: false })
            expect(checkout?.reservation).toBeFalsy()
            expect(cancellation).toMatchObject({ status: "completed", cancelAtPeriodEnd: false })
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("blocks cancellation while an invoice refund is unresolved", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("PendCancel", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
        onTestFinished(() => cancelSubscription.mockRestore())

        try {
            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            const pendingRefund = await refunds.reserveRefund(fixture.invoiceId, owner.user.id, false, true)
            expect(pendingRefund.status).toBe("pending")

            const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
            await expect(service.cancelMembership(fixture.subscriptionId, owner.user.id))
                .rejects.toMatchObject({ statusCode: 409 })

            const [cancellations] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.subscriptionId)}
                AND kind = "membership_cancellation"
            `)
            expect(cancellations).toHaveLength(0)
            expect(cancelSubscription).not.toHaveBeenCalled()
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("cancels a membership with an already-completed invoice refund without refunding twice", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("InvRefunded", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId: fixture.providerSubscriptionId,
            cancelAtPeriodEnd: false,
        })
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        try {
            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            const existingRefund = await refunds.reserveRefund(fixture.invoiceId, owner.user.id)
            await refunds.recordRefundResult(existingRefund.id, {
                providerResourceId: `re_test_existing_invoice_refund_${uniqueTestId(12)}`,
                status: "succeeded",
            })

            const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
            const cancellation = await service.cancelMembership(fixture.subscriptionId, owner.user.id)

            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${recordSql(owner.user.id)} LIMIT 1
            `)
            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription
                WHERE id = ${recordSql(fixture.subscriptionId)}
                LIMIT 1
            `)
            expect(cancellation).toMatchObject({ status: "completed", cancelAtPeriodEnd: false })
            expect(refundPayment).not.toHaveBeenCalled()
            expect(cancelSubscription).toHaveBeenCalledOnce()
            expect(wallet?.tokens).toBe(0)
            expect(membership).toEqual({ status: "canceled", cancelAtExpiry: false })
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("cancels after an admin invoice refund succeeds and confirms it asynchronously", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("InvAdminRef", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const eventId = `evt_admin_invoice_refund_${uniqueTestId(12)}`
        const resourceId = `re_test_admin_invoice_refund_${uniqueTestId(12)}`
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment").mockResolvedValue({
            providerResourceId: resourceId,
            status: "pending",
        })
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId: fixture.providerSubscriptionId,
            cancelAtPeriodEnd: false,
        })
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        try {
            const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
            const refund = await service.refund(fixture.invoiceId, admin.user.id, true)
            expect(refund.status).toBe("pending")
            expect(cancelSubscription).not.toHaveBeenCalled()

            await admin.query(`
                CREATE paymentEvent SET event = {
                    id: ${JSON.stringify(eventId)},
                    type: "v1.refund.updated"
                };
            `)
            const confirmation: PaymentConfirmation = {
                event: { id: eventId, type: "v1.refund.updated" },
                action: { type: "payment.adjustment" },
                resource: {
                    type: "payment_adjustment",
                    kind: "refund",
                    id: resourceId,
                    status: "succeeded",
                    amount: 500,
                    currency: "cad",
                    operationId: refund.id,
                    invoiceId: fixture.providerInvoiceId,
                },
            }
            await service.processRefundConfirmation(confirmation)
            await service.processRefundConfirmation(confirmation)

            expect(refundPayment).toHaveBeenCalledOnce()
            expect(cancelSubscription).toHaveBeenCalledOnce()
            expect(cancelSubscription).toHaveBeenCalledWith({
                providerSubscriptionId: fixture.providerSubscriptionId,
                cancelAtPeriodEnd: false,
                operationId: expect.any(String),
            })

            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription
                WHERE id = ${recordSql(fixture.subscriptionId)}
                LIMIT 1
            `)
            const [[cancellation]] = await admin.query<{ id: string, status: string, cancelAtPeriodEnd: boolean }[][]>(`
                SELECT id, status, cancelAtPeriodEnd FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.subscriptionId)}
                AND kind = "membership_cancellation"
                LIMIT 1
            `)
            const [[cancellationRequest]] = await admin.query<{ actor: string }[][]>(`
                SELECT actor FROM paymentHistory
                WHERE target = ${recordSql(cancellation?.id ?? "")}
                AND action = "membership.cancellation.requested"
                LIMIT 1
            `)
            expect(membership).toEqual({ status: "canceled", cancelAtExpiry: false })
            expect(cancellation).toMatchObject({ status: "completed", cancelAtPeriodEnd: false })
            expect(cancellationRequest?.actor).toBe(admin.user.id)
        }
        finally {
            await deleteDirectRefundMembership(fixture)
            await admin.query(`DELETE paymentEvent WHERE event.id = ${JSON.stringify(eventId)};`)
        }
    })

    testWithSettings("cancels immediately after admin recovery confirms an invoice refund", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("AdminRef", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const resourceId = `re_test_admin_recovered_${uniqueTestId(12)}`
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId: fixture.providerSubscriptionId,
            cancelAtPeriodEnd: false,
        })
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        try {
            const refunds = new RefundManager(paymentProviderConfig.payments.currency)
            const refund = await refunds.reserveRefund(fixture.invoiceId, owner.user.id, false, true)
            await refunds.markRefundUncertain(refund.id)

            const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
            await service.resolveRecovery(refund.id, admin.user.id, "provider_succeeded", resourceId)

            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription
                WHERE id = ${recordSql(fixture.subscriptionId)}
                LIMIT 1
            `)
            const [[cancellation]] = await admin.query<{ status: string, cancelAtPeriodEnd: boolean }[][]>(`
                SELECT status, cancelAtPeriodEnd FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.subscriptionId)}
                AND kind = "membership_cancellation"
                LIMIT 1
            `)
            expect(refundPayment).not.toHaveBeenCalled()
            expect(cancelSubscription).toHaveBeenCalledWith({
                providerSubscriptionId: fixture.providerSubscriptionId,
                cancelAtPeriodEnd: false,
                operationId: expect.any(String),
            })
            expect(membership).toEqual({ status: "canceled", cancelAtExpiry: false })
            expect(cancellation).toMatchObject({ status: "completed", cancelAtPeriodEnd: false })
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("keeps the membership active when a direct invoice refund fails", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("InvFailRef", `Test${uniqueTestId(12)}!`)
        const fixture = await createDirectRefundMembership(owner.user.id, uniqueTestId(16))
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment").mockResolvedValue({
            providerResourceId: `re_test_failed_invoice_refund_${uniqueTestId(12)}`,
            status: "failed",
        })
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription").mockResolvedValue({
            providerSubscriptionId: fixture.providerSubscriptionId,
            cancelAtPeriodEnd: false,
        })
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        try {
            const service = PaymentService.fromRuntimeConfig(paymentProviderConfig)
            const refund = await service.refund(fixture.invoiceId, owner.user.id)

            const [[wallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${recordSql(owner.user.id)} LIMIT 1
            `)
            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry FROM subscription
                WHERE id = ${recordSql(fixture.subscriptionId)}
                LIMIT 1
            `)
            const [cancellations] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM paymentAdjustment
                WHERE target = ${recordSql(fixture.subscriptionId)}
                AND kind = "membership_cancellation"
            `)
            expect(refund.status).toBe("failed")
            expect(wallet?.tokens).toBe(1024)
            expect(membership).toEqual({ status: "active", cancelAtExpiry: false })
            expect(cancellations).toHaveLength(0)
            expect(cancelSubscription).not.toHaveBeenCalled()
        }
        finally {
            await deleteDirectRefundMembership(fixture)
        }
    })

    testWithSettings("recovers local operations without provider calls or unapproved wallet and membership changes", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const owner = await temporaryAccounts.create("RecoveryOwn", `Test${uniqueTestId(12)}!`)
        const suffix = uniqueTestId(16)
        const refundCheckoutId = `checkout:recoverySuccess${suffix}`
        const refundOperationId = `paymentAdjustment:recoverySuccess${suffix}`
        const restoredCheckoutId = `checkout:recoveryRestored${suffix}`
        const restoredOperationId = `paymentAdjustment:recoveryRestored${suffix}`
        const membershipCheckoutId = `checkout:recoveryCancel${suffix}`
        const subscriptionId = `subscription:recoveryCancel${suffix}`
        const invoiceId = `subscriptionInvoice:recoveryCancel${suffix}`
        const cancelOperationId = `paymentAdjustment:recoveryCancel${suffix}`
        const userRecord = recordSql(owner.user.id)
        const tokenProductId = await getProductId("token-package-1")
        const refundPayment = vi.spyOn(StripePaymentProvider.prototype, "refundPayment")
        const cancelSubscription = vi.spyOn(StripePaymentProvider.prototype, "cancelSubscription")
        onTestFinished(() => {
            refundPayment.mockRestore()
            cancelSubscription.mockRestore()
        })

        try {
            await createMembershipCheckout(owner.user.id, membershipCheckoutId, "month")
            await admin.query(`
                UPDATE ${userRecord} SET tokens = 0;
                CREATE ONLY ${recordSql(refundCheckoutId)} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(`cs_test_recovery_${suffix}`)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(tokenProductId)},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    total = 500,
                    currency = "cad",
                    completedAt = time::now();
                CREATE ONLY ${recordSql(refundOperationId)} SET
                    kind = "voluntary_refund",
                    target = ${recordSql(refundCheckoutId)},
                    events = [],
                    status = "review",
                    reason = "provider_conflict",
                    debitAppliedAt = time::now();
                UPDATE ${recordSql(membershipCheckoutId)} SET
                    status = "complete",
                    provider.subscriptionId = ${JSON.stringify(`sub_test_recovery_${suffix}`)};
                CREATE ONLY ${recordSql(subscriptionId)} SET
                    checkout = ${recordSql(membershipCheckoutId)},
                    status = "active",
                    startsAt = time::now() - 1d,
                    expiresAt = time::now() + 30d,
                    cancelAtExpiry = false;
                CREATE ONLY ${recordSql(invoiceId)} SET
                    subscription = ${recordSql(subscriptionId)},
                    provider = { invoiceId: ${JSON.stringify(`in_test_recovery_${suffix}`)} },
                    status = "paid",
                    amount = 500,
                    currency = "cad",
                    periodStart = time::now() - 1d,
                    periodEnd = time::now() + 30d,
                    paidAt = time::now();
                CREATE ONLY ${recordSql(cancelOperationId)} SET
                    kind = "membership_cancellation",
                    target = ${recordSql(subscriptionId)},
                    events = [],
                    status = "review",
                    refundInvoice = ${recordSql(invoiceId)},
                    cancelAtPeriodEnd = false;
                CREATE ONLY ${recordSql(`paymentAdjustment:linkedRefund${suffix}`)} SET
                    kind = "voluntary_refund",
                    target = ${recordSql(invoiceId)},
                    events = [],
                    status = "review",
                    debitAppliedAt = time::now();
                CREATE paymentHistory SET
                    actor = ${userRecord},
                    target = ${recordSql(cancelOperationId)},
                    action = "membership.cancellation.requested",
                    details = { cancelAtPeriodEnd: false, reservedTokens: 1024 };
            `)

            expectStatus(await owner.fetchRaw("/api/admin/payments/operations"), 403, "member recovery access")
            const managerReviews = await PaymentService.fromRuntimeConfig(paymentProviderConfig)
                .listPaymentOperationsUnderReview()
            expect(managerReviews.map(operation => operation.id)).toContain(refundOperationId)
            const reviewsResponse = await admin.fetchRaw<PaymentRecovery[]>("/api/admin/payments/operations")
            expectStatus(reviewsResponse, 200)
            const reviews = reviewsResponse._data
            if (!reviews) throw new Error("Payment recovery response did not include operations.")
            const refundRecovery = reviews.find(item => item.id === refundOperationId)
            expect(refundRecovery).toMatchObject({
                tokenAmount: 1024,
                tokensReserved: true,
                providerPaymentId: `cs_test_recovery_${suffix}`,
            })
            expect(refundRecovery).not.toHaveProperty("target")
            expect(refundRecovery).not.toHaveProperty("status")
            expect(refundRecovery).not.toHaveProperty("reservedTokens")
            const cancellationRecovery = reviews.find(item => item.id === cancelOperationId)
            expect(cancellationRecovery).toMatchObject({
                linkedRefundStatus: "review",
            })
            expect(cancellationRecovery).not.toHaveProperty("target")
            expect(cancellationRecovery).not.toHaveProperty("linkedRefundTarget")
            expect(cancellationRecovery).not.toHaveProperty("amount")

            expectStatus(await admin.fetchRaw(`/api/admin/payments/operations/${extractId(refundOperationId)}/resolve`, {
                method: "POST",
                body: {
                    outcome: "provider_succeeded",
                    providerResourceId: `re_test_admin_verified_${suffix}`,
                },
            }), 204, "admin-confirmed refund success")
            const [[walletAfterSuccess]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[resolvedRefund]] = await admin.query<{ status: string, resolution: string, providerResourceId: string }[][]>(`
                SELECT status, resolution, providerResourceId
                FROM paymentAdjustment
                WHERE id = ${recordSql(refundOperationId)}
                LIMIT 1
            `)
            expect(walletAfterSuccess?.tokens).toBe(0)
            expect(resolvedRefund).toMatchObject({
                status: "completed",
                resolution: "admin_provider_succeeded",
                providerResourceId: `re_test_admin_verified_${suffix}`,
            })

            expectStatus(await admin.fetchRaw(`/api/admin/payments/operations/${extractId(cancelOperationId)}/resolve`, {
                method: "POST",
                body: { outcome: "provider_succeeded" },
            }), 409, "cancellation blocked by unresolved invoice refund")
            expectStatus(await admin.fetchRaw(`/api/admin/payments/operations/${extractId(cancelOperationId)}/resolve`, {
                method: "POST",
                body: { outcome: "no_action" },
            }), 204, "admin no-action decision")

            await admin.query(`
                UPDATE ${userRecord} SET tokens = 1024;
                CREATE ONLY ${recordSql(restoredCheckoutId)} SET
                    user = ${userRecord},
                    provider = { sessionId: ${JSON.stringify(`cs_test_restored_${suffix}`)} },
                    mode = "payment",
                    items = [{
                        name: "1,024 tokens",
                        price: 500,
                        quantity: 1,
                        product: ${recordSql(tokenProductId)},
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    total = 500,
                    currency = "cad",
                    completedAt = time::now();
                CREATE ONLY ${recordSql(restoredOperationId)} SET
                    kind = "voluntary_refund",
                    target = ${recordSql(restoredCheckoutId)},
                    events = [],
                    status = "review",
                    reason = "provider_conflict";
            `)

            expectStatus(await admin.fetchRaw(`/api/admin/payments/operations/${extractId(restoredOperationId)}/resolve`, {
                method: "POST",
                body: {
                    outcome: "provider_succeeded",
                    providerResourceId: `re_test_already_restored_${suffix}`,
                },
            }), 409, "refund success after tokens were restored")
            const [[finalWallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[cancellation]] = await admin.query<{ status: string, resolution: string }[][]>(`
                SELECT status, resolution
                FROM paymentAdjustment
                WHERE id = ${recordSql(cancelOperationId)}
                LIMIT 1
            `)
            const [[membership]] = await admin.query<{ status: string, cancelAtExpiry: boolean }[][]>(`
                SELECT status, cancelAtExpiry
                FROM subscription
                WHERE id = ${recordSql(subscriptionId)}
                LIMIT 1
            `)
            expect(finalWallet?.tokens).toBe(1024)
            expect(cancellation).toMatchObject({ status: "review", resolution: "admin_no_action" })
            expect(membership).toEqual({ status: "active", cancelAtExpiry: false })
            expect(refundPayment).not.toHaveBeenCalled()
            expect(cancelSubscription).not.toHaveBeenCalled()
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target IN [
                    ${recordSql(refundOperationId)},
                    ${recordSql(cancelOperationId)},
                    ${recordSql(restoredOperationId)},
                    ${recordSql(subscriptionId)},
                    ${recordSql(refundCheckoutId)},
                    ${recordSql(restoredCheckoutId)},
                    ${recordSql(membershipCheckoutId)}
                ];
                DELETE paymentAdjustment WHERE id = ${recordSql(refundOperationId)}
                    OR id = ${recordSql(`paymentAdjustment:linkedRefund${suffix}`)}
                    OR id = ${recordSql(restoredOperationId)};
                DELETE paymentAdjustment WHERE target = ${recordSql(subscriptionId)};
                DELETE ${recordSql(invoiceId)};
                DELETE ${recordSql(subscriptionId)};
                DELETE ${recordSql(refundCheckoutId)};
                DELETE ${recordSql(restoredCheckoutId)};
                DELETE ${recordSql(membershipCheckoutId)};
            `)
        }
    })
})
