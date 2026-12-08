import { describe, expect, it, onTestFinished, vi } from "vitest"
import { RecordId } from "surrealdb"
import type { AppSettings } from "../../shared/types"
import type { Checkout, MembershipOffer, PaymentConfirmation, Product, ProductCatalog, ProductDraftInput, SubscriptionInvoiceStatus, TokenPackageOffer } from "../../shared/types/payments"
import { parseRecordId } from "../../shared/utils/records"
import { ProductPurchaseWorkflow } from "../../server/utils/payments/ProductPurchaseWorkflow"
import { SubscriptionService } from "../../server/utils/payments/SubscriptionService"
import { NotificationManager } from "../../server/utils/repos/NotificationManager"
import { tokenBalanceLimit } from "../../shared/utils/tokens"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")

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
    const membershipId = await getProductId("community-membership")
    const checkoutRecord = recordSql(checkoutId)
    const sessionId = `cs_test_${uniqueTestId(12)}`
    await admin.query(`
        CREATE ONLY ${checkoutRecord} SET
            user = ${recordSql(userId)},
            provider = { id: "stripe", sessionId: ${JSON.stringify(sessionId)} },
            mode = "subscription",
            items = [{
                name: "Community membership",
                price: 500,
                quantity: 1,
                product: ${recordSql(membershipId)},
                type: "membership",
                fulfillment: { tier: "community" },
                subscription: { interval: ${JSON.stringify(interval)} },
                status: "pending"
            }],
            status = "open",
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

function makeInvoiceConfirmation(input: {
    checkoutId: string
    eventId: string
    eventType: string
    invoiceId: string
    paidAt?: number
    periodEnd: number
    periodStart: number
    status: SubscriptionInvoiceStatus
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

function installDatabaseQueryBridge() {
    class RemoteDatabaseQuery {
        private readonly statements: string[] = []
        private readonly parameters: Record<string, unknown> = {}
        private readonly recordParameters = new Set<string>()
        private transaction = false

        addSql(sql: string) {
            this.statements.push(sql)
            return this
        }

        addTransaction() {
            this.transaction = true
            return this
        }

        addRecord(key: string, record: string | null | undefined) {
            this.parameters[key] = record
            this.recordParameters.add(key)
            return this
        }

        addArray(key: string, values: object[], fields: string[]) {
            this.parameters[key] = values.map((value) => {
                const normalized: Record<string, unknown> = { ...value }
                for (const field of fields) {
                    const record = normalized[field]
                    if (typeof record !== "string") continue

                    const parsed = parseRecordId(record)
                    if (parsed) {
                        normalized[field] = new RecordId(parsed.table, parsed.id)
                    }
                }
                return normalized
            })
            return this
        }

        addParameter(key: string, value: unknown) {
            this.parameters[key] = value
            return this
        }

        async execute<T>() {
            return await admin.query<T[][]>(this.query())
        }

        async queryAll<T>() {
            const [rows] = await this.execute<T>()
            return rows ?? []
        }

        async queryValue<T>() {
            const responses = await this.execute<unknown>()
            const value = responses[0]
            return (Array.isArray(value) && value.length === 1 ? value[0] : value) as T
        }

        private query() {
            let sql = this.statements.join("\n")
            for (const [key, value] of Object.entries(this.parameters).sort(([left], [right]) => right.length - left.length)) {
                const serialized = this.recordParameters.has(key) && typeof value === "string"
                    ? recordSql(value)
                    : value instanceof Date
                        ? `d${JSON.stringify(value.toISOString())}`
                    : JSON.stringify(value) ?? "NONE"
                sql = sql.replaceAll(`$${key}`, serialized)
            }
            return this.transaction ? `RETURN { ${sql} };` : sql
        }
    }

    vi.stubGlobal("DatabaseQuery", RemoteDatabaseQuery)
    onTestFinished(() => vi.unstubAllGlobals())
}

describe("payments and subscriptions", () => {
    it.each(["resume", "retry"])("requires authentication to %s a store checkout", async (action) => {
        const anonymousResponse = await fetch(`/api/store/purchases/${action}`, {
            method: "POST",
            body: { checkoutId: "checkout:anonymous" },
        })
        expectStatus(anonymousResponse, 401)
    })

    it("requires authentication to start a subscription checkout", async () => {
        const response = await fetch("/api/store/subscriptions/checkout", { method: "POST" })
        expectStatus(response, 401)
    })

    testWithSettings("persists and validates the checkout feature setting", async ({ appSettings }) => {
        const original = appSettings.original
        expect(original.payments.checkout.enabled).toBe(false)

        const invalidSettings = {
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: "true" },
            },
        }
        expectStatus(await admin.fetchRaw("/api/admin/settings/default/update", {
            method: "POST",
            body: invalidSettings,
        }), 400)
        expect(await admin.fetch("/api/settings/default")).toEqual(original)

        const updatedSettings = {
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: true },
            },
        }
        expectStatus(await appSettings.update(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.payments.checkout.enabled).toBe(true)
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

            const product = await admin.fetch<Product>("/api/admin/products/create", {
                method: "POST",
                body: draft,
            })
            const productId = parseRecordId(product.id)?.id
            if (!productId) throw new Error(`Invalid product ID: ${product.id}`)

            const invalidUpdate = await admin.fetchRaw(`/api/admin/products/${productId}/update`, {
                method: "POST",
                body: { ...draft, type: "Invalid Type" },
            })
            expectStatus(invalidUpdate, 400)
        }
        finally {
            await admin.query(`DELETE product WHERE key = ${JSON.stringify(key)};`)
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
        const disabledResponse = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }] },
        })
        expectStatus(disabledResponse, 403)

        const disabledSubscriptionResponse = await admin.fetchRaw("/api/store/subscriptions/checkout", {
            method: "POST",
        })
        expectStatus(disabledSubscriptionResponse, 403)

        const enabledSettings = {
            ...appSettings.original,
            payments: {
                ...appSettings.original.payments,
                checkout: { enabled: true },
            },
        }
        expectStatus(await appSettings.update(enabledSettings), 200)

        const unsupportedOffer = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: "product:unknown_v1", quantity: 1 }] },
        })
        expectStatus(unsupportedOffer, 400)

        const clientPrice = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }], price: 1 },
        })
        expectStatus(clientPrice, 400)

        const invalidQuantity = await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: "product:token_package_1_v1", quantity: 0 }] },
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

    it("lists the persisted token products publicly", async () => {
        const response = await fetch("/api/store/products")
        expectStatus(response, 200)

        const catalog = await response.json() as ProductCatalog<TokenPackageOffer>
        expect(catalog.currency).toBe("cad")
        expect(catalog.offers).toEqual([])
    })

    it("keeps seeded membership offers in draft until an administrator publishes one", async () => {
        const membershipId = await getProductId("community-membership")
        const response = await fetch("/api/store/subscriptions")
        expectStatus(response, 200)

        const catalog = await response.json() as ProductCatalog<MembershipOffer>
        expect(catalog.offers.some(offer => offer.id === membershipId)).toBe(false)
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
                    provider = { id: "stripe" },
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

    testWithSettings("retries deferred token credits and ignores duplicate fulfillment", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("TokenTest", `Test${uniqueTestId(12)}!`)
        const tokenProductId = await getProductId("token-package-1")
        const checkoutId = `checkout:tokenRetry${uniqueTestId(16)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)

        try {
            await admin.query(`
                UPDATE ${userRecord} SET tokens = ${tokenBalanceLimit};
                CREATE ONLY ${checkoutId} SET
                    user = ${userRecord},
                    provider = { id: "stripe" },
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

            const purchases = new ProductPurchaseWorkflow("stripe")
            await purchases.fulfillCheckout(checkout)

            const [deferredBeforeRetry] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM purchaseHistory
                WHERE target = ${checkoutRecord} AND order = 0 AND action = "tokens.deferred"
            `)
            expect(deferredBeforeRetry).toHaveLength(1)

            await admin.query(`UPDATE ${userRecord} SET tokens = ${tokenBalanceLimit - 1024};`)
            await purchases.retryPending()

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

            await purchases.fulfillCheckout(checkout)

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
                SELECT id, action FROM purchaseHistory
                WHERE target = ${checkoutRecord} AND order = 0
            `)

            expect(accountAfterRetry?.tokens).toBe(tokenBalanceLimit)
            expect(checkoutAfterRetry?.items[0]?.status).toBe("fulfilled")
            expect(purchaseEvents?.filter(event => event.action === "tokens.deferred")).toHaveLength(1)
            expect(purchaseEvents?.filter(event => event.action === "tokens.credited")).toHaveLength(1)
        }
        finally {
            await admin.query(`
                DELETE purchaseHistory WHERE target = ${checkoutRecord};
                DELETE ${checkoutId};
            `)
        }
    })

    testWithSettings("records a paid membership invoice once after a failed attempt", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("MemInvoice", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:memberInvoice${uniqueTestId(16)}`
        const invoiceId = `in_test_membership_${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const subscriptionId = `sub_test_${uniqueTestId(12)}`
        const periodStart = 1_893_456_000
        const periodEnd = 1_896_134_400
        const service = new SubscriptionService("stripe")

        try {
            const checkout = await createMembershipCheckout(account.user.id, checkoutId, "month")
            await service.processConfirmation({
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

            await service.processConfirmation(makeInvoiceConfirmation({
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

            await service.processConfirmation(makeInvoiceConfirmation({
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
            await service.processConfirmation(makeInvoiceConfirmation({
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
            await service.processConfirmation(makeInvoiceConfirmation({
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
            const [[benefit]] = await admin.query<{ id: string, status: string, details: { tokens: number, interval: string } }[][]>(`
                SELECT id, status, details
                FROM subscriptionBenefit
                WHERE invoice = ${recordSql(invoice.id)}
                AND type = "token_stipend"
                LIMIT 1
            `)
            if (!benefit) throw new Error("Membership stipend benefit was not created.")
            const [[accountAfterPaid]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [purchaseEvents] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM purchaseHistory
                WHERE target = ${recordSql(benefit.id)}
            `)

            expect(subscription?.status).toBe("active")
            expect(subscription?.startsAt).toContain("2030-01-01")
            expect(subscription?.expiresAt).toContain("2030-02-01")
            expect(invoice?.status).toBe("paid")
            expect(invoice?.periodStart).toContain("2030-01-01")
            expect(invoice?.periodEnd).toContain("2030-02-01")
            expect(invoice?.paidAt).toContain("2030-01-01")
            expect(benefit).toMatchObject({
                status: "applied",
                details: { tokens: 1_024, interval: "month" },
            })
            expect(accountAfterPaid?.tokens).toBe(1_280)
            expect(purchaseEvents?.map(event => event.action)).toEqual(["membership.stipend.applied"])
        }
        finally {
            await admin.query(`
                DELETE purchaseHistory WHERE target IN (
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

    testWithSettings("skips capped stipends, transitions overdue subscriptions, and honors provider cancellation", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("MemberCap", `Test${uniqueTestId(12)}!`)
        const checkoutId = `checkout:memberCap${uniqueTestId(16)}`
        const invoiceId = `in_test_member_cap_${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const userRecord = recordSql(account.user.id)
        const subscriptionId = `sub_test_${uniqueTestId(12)}`
        const notification = vi.spyOn(NotificationManager, "send").mockResolvedValue()
        const service = new SubscriptionService("stripe")
        const periodStart = 1_893_456_000
        const periodEnd = 1_896_134_400

        try {
            await admin.query(`UPDATE ${userRecord} SET tokens = ${tokenBalanceLimit - 1};`)
            const checkout = await createMembershipCheckout(account.user.id, checkoutId, "month")
            await service.processConfirmation({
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
            await service.processConfirmation(paidInvoice)
            await service.processConfirmation({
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
                SELECT action FROM purchaseHistory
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
            await service.cleanupExpired()
            const [[subscriptionAfterOverdue]] = await admin.query<{ status: string }[][]>(`
                SELECT status FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            expect(subscriptionAfterOverdue?.status).toBe("overdue")

            await admin.query(`
                UPDATE subscription SET status = "active", cancelAtExpiry = true
                WHERE checkout = ${checkoutRecord};
            `)
            await service.cleanupExpired()
            const [[subscriptionAfterScheduledCancel]] = await admin.query<{ status: string }[][]>(`
                SELECT status FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            expect(subscriptionAfterScheduledCancel?.status).toBe("active")

            const canceledAt = "2030-02-01T00:00:00.000Z"
            await service.processConfirmation({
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
        }
        finally {
            notification.mockRestore()
            await admin.query(`
                DELETE purchaseHistory WHERE target IN (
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

    it("rejects unsupported methods on the public checkout route", async () => {
        const response = await admin.fetchRaw("/api/store/checkout", {
            method: "DELETE",
            body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }] },
        })
        expectStatus(response, 405)
    })

    testWithSettings("gates store checkout recovery and validates checkout IDs", async ({ appSettings }) => {
        const disabledResponse = await admin.fetchRaw("/api/store/purchases/resume", {
            method: "POST",
            body: { checkoutId: "user:not-a-checkout" },
        })
        expectStatus(disabledResponse, 403)

        const enabledSettings = {
            ...appSettings.original,
            payments: {
                ...appSettings.original.payments,
                checkout: { enabled: true },
            },
        }
        expectStatus(await appSettings.update(enabledSettings), 200)

        for (const action of ["resume", "retry"]) {
            const response = await admin.fetchRaw(`/api/store/purchases/${action}`, {
                method: "POST",
                body: { checkoutId: "user:not-a-checkout" },
            })
            expectStatus(response, 400)
        }
    })

    it("rejects webhook requests without a Stripe signature", async () => {
        const response = await fetch("/api/webhooks/stripe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        })
        expectStatus(response, 400)
    })
})
