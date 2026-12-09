import { describe, expect, it, onTestFinished, vi } from "vitest"
import type { AppSettings } from "../../shared/types"
import type { MembershipHistoryItem } from "../../shared/types/memberships"
import type { UserProfileView } from "../../shared/types/profiles"
import type { Checkout, MembershipOffer, PaymentAdjustmentResource, PaymentAdjustmentReview, PaymentConfirmation, PaymentProviderConfig, Product, ProductCatalog, ProductDraftInput, PurchaseHistory, SubscriptionInvoiceStatus, TokenPackageOffer } from "../../shared/types/payments"
import { extractId, parseRecordId } from "../../shared/utils/records"
import { PaymentManager } from "../../server/utils/payments/PaymentManager"
import { PaymentAdjustmentManager } from "../../server/utils/payments/PaymentAdjustmentManager"
import { RefundManager } from "../../server/utils/payments/RefundManager"
import { PaymentAdjustmentService } from "../../server/utils/payments/PaymentAdjustmentService"
import { ProductPurchaseWorkflow } from "../../server/utils/payments/ProductPurchaseWorkflow"
import { SubscriptionPurchaseWorkflow } from "../../server/utils/payments/SubscriptionPurchaseWorkflow"
import { SubscriptionService } from "../../server/utils/payments/SubscriptionService"
import { NotificationManager } from "../../server/utils/repos/NotificationManager"
import { tokenBalanceLimit } from "../../shared/utils/tokens"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")
const paymentProviderConfig: PaymentProviderConfig = {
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
            reservation = ${recordSql(membershipId)},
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

async function createAuditCheckout(userId: string, checkoutId: string): Promise<void> {
    await admin.query(`
        CREATE ONLY ${recordSql(checkoutId)} SET
            user = ${recordSql(userId)},
            provider = { id: "stripe" },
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
    class RemoteDatabaseQuery {
        private readonly statements: string[] = []
        private readonly parameters: Record<string, unknown> = {}
        private readonly recordParameters = new Set<string>()
        private readonly recordArrayParameters = new Set<string>()
        private readonly arrayRecordFields = new Map<string, Set<string>>()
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

        addRecords(key: string, records: string[]) {
            this.parameters[key] = records
            this.recordArrayParameters.add(key)
            return this
        }

        addArray(key: string, values: object[], fields: string[]) {
            this.parameters[key] = values.map((value) => {
                const normalized: Record<string, unknown> = { ...value }
                for (const field of fields) {
                    const record = normalized[field]
                    if (typeof record !== "string") continue

                    if (parseRecordId(record)) normalized[field] = record
                }
                return normalized
            })
            this.arrayRecordFields.set(key, new Set(fields))
            return this
        }

        addParameter(key: string, value: unknown) {
            this.parameters[key] = value
            return this
        }

        async execute<T>() {
            const query = this.query()
            const maxAttempts = this.transaction ? 3 : 1
            for (let attempt = 0; attempt < maxAttempts; attempt++) {
                try {
                    return await admin.query<T[][]>(query)
                }
                catch (error) {
                    const isFinalAttempt = attempt === maxAttempts - 1
                    const isConflict = error instanceof Error && error.message.includes("Transaction conflict:")
                    if (!this.transaction || !isConflict || isFinalAttempt) throw error
                }
            }
            throw new Error("Database query did not return a response.")
        }

        async queryOne<T>() {
            const [rows] = await this.execute<T>()
            const result = rows?.[0]
            if (result === undefined) throw new Error("This queryOne returns nothing.")
            return result
        }

        async queryAll<T>() {
            const [rows] = await this.execute<T>()
            return rows ?? []
        }

        async queryOptional<T>() {
            const [rows] = await this.execute<T>()
            return rows?.[0]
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
                    : this.recordArrayParameters.has(key) && Array.isArray(value)
                        ? `[${value.map(record => recordSql(String(record))).join(", ")}]`
                    : this.arrayRecordFields.has(key) && Array.isArray(value)
                        ? `[${value.map(item => {
                            if (!item || typeof item !== "object" || Array.isArray(item)) return JSON.stringify(item) ?? "NONE"
                            const recordFields = this.arrayRecordFields.get(key)
                            const fields = Object.entries(item).map(([field, nested]) => {
                                const fieldValue = recordFields?.has(field) && typeof nested === "string"
                                    ? recordSql(nested)
                                    : JSON.stringify(nested) ?? "NONE"
                                return `${field}: ${fieldValue}`
                            })
                            return `{ ${fields.join(", ")} }`
                        }).join(", ")}]`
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

describe("Store purchase authorization", () => {
    it.each(["resume", "retry"])("requires authentication to %s a store checkout", async (action) => {
        const anonymousResponse = await fetch(`/api/store/purchases/${action}`, {
            method: "POST",
            body: { checkoutId: "checkout:anonymous" },
        })
        expectStatus(anonymousResponse, 401)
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
    testWithSettings("prevents duplicate checkouts until cancellation, failure, or expiry releases the reservation", async ({ temporaryAccounts }) => {
        installDatabaseQueryBridge()
        const account = await temporaryAccounts.create("MemDuplicate", `Test${uniqueTestId(12)}!`)
        const offerId = uniqueTestId(16)
        const productId = `product:membershipDuplicate${offerId}`
        const productRecord = recordSql(productId)
        const paymentManager = new PaymentManager(paymentProviderConfig)
        const checkoutIds: string[] = []
        const subscriptionId = `subscription:memberDuplicate${uniqueTestId(16)}`
        let productCreated = false
        let subscriptionCreated = false

        try {
            await admin.query(`
                CREATE ONLY ${productRecord} SET
                    type = "membership",
                    status = "active",
                    key = ${JSON.stringify(`membership-duplicate-${offerId.toLowerCase()}`)},
                    version = 1,
                    name = "Test membership",
                    price = 500,
                    billing = { mode: "subscription", interval: "month" },
                    fulfillment = { tier: "community" };
            `)
            productCreated = true
            const request = await new SubscriptionPurchaseWorkflow(paymentProviderConfig)
                .prepareCheckout(account.user.id, productId)
            const attempts = await Promise.allSettled([
                paymentManager.createSubscriptionCheckout(request),
                paymentManager.createSubscriptionCheckout(request),
            ])
            const created = attempts.filter((attempt): attempt is PromiseFulfilledResult<Checkout> => attempt.status === "fulfilled")
            const rejected = attempts.filter((attempt): attempt is PromiseRejectedResult => attempt.status === "rejected")
            checkoutIds.push(...created.map(attempt => attempt.value.id))
            expect(created).toHaveLength(1)
            expect(rejected).toHaveLength(1)
            expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 })

            const initialCheckout = created[0]?.value
            if (!initialCheckout) throw new Error("The initial membership Checkout was not created.")
            expect(initialCheckout.reservation).toBe(productId)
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
            }

            await new SubscriptionService(paymentProviderConfig).processConfirmation({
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
            const repurchase = await paymentManager.createSubscriptionCheckout(request)
            checkoutIds.push(repurchase.id)
            expect(repurchase.status).toBe("creating")

            await paymentManager.failCheckout(repurchase.id)
            const afterFailure = await paymentManager.createSubscriptionCheckout(request)
            checkoutIds.push(afterFailure.id)

            await paymentManager.markCheckoutExpired(afterFailure.id)
            const afterExpiry = await paymentManager.createSubscriptionCheckout(request)
            checkoutIds.push(afterExpiry.id)
        }
        finally {
            if (checkoutIds.length) {
                const checkoutRecords = checkoutIds.map(recordSql).join(",")
                const subscriptionRecord = recordSql(subscriptionId)
                await admin.query(`
                    DELETE purchaseHistory WHERE target IN [${checkoutRecords}]
                        OR ${subscriptionCreated ? `target = ${subscriptionRecord}` : "false"};
                    DELETE subscription WHERE checkout IN [${checkoutRecords}];
                    DELETE checkout WHERE id IN [${checkoutRecords}];
                `)
            }
            if (productCreated) await admin.query(`DELETE ${productRecord};`)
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
            tokens: { enabled: false },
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
        expect(savedSettings.tokens.enabled).toBe(false)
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
            body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }] },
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
                body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }] },
            }), 403, `${disabledCapability} blocks token checkout`)
        }
        expectStatus(await appSettings.update({
            ...enabledSettings,
            tokens: { enabled: false },
        }), 200)
        expectStatus(await fetch("/api/store/products"), 403, "token use blocks token catalog")
        expectStatus(await admin.fetchRaw("/api/store/checkout", {
            method: "POST",
            body: { items: [{ product: "product:token_package_1_v1", quantity: 1 }] },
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
                body: { product: "product:community-membership" },
            }), 403, `${disabledCapability} blocks membership checkout`)
        }
        expectStatus(await appSettings.update({
            ...enabledSettings,
            tokens: { enabled: false },
        }), 200)
        expectStatus(await fetch("/api/store/subscriptions"), 403, "token use blocks membership catalog")
        expectStatus(await admin.fetchRaw("/api/store/subscriptions/checkout", {
            method: "POST",
            body: { product: "product:community-membership" },
        }), 403, "token use blocks membership checkout")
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

        const membershipId = await getProductId("community-membership")
        const response = await fetch("/api/store/subscriptions")
        expectStatus(response, 200)

        const catalog = await response.json() as ProductCatalog<MembershipOffer>
        expect(catalog.offers.some(offer => offer.id === membershipId)).toBe(false)
    })

})

describe("Purchase history and token fulfillment", () => {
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

    testWithSettings("allows admins to view all purchase logs", async ({ temporaryAccounts }) => {
        const owner = await temporaryAccounts.create("LogOwner", `Test${uniqueTestId(12)}!`)
        const other = await temporaryAccounts.create("OtherLogger", `Test${uniqueTestId(12)}!`)
        const ownerEventId = `purchaseHistory:ownerLog${uniqueTestId(16)}`
        const otherEventId = `purchaseHistory:otherLog${uniqueTestId(16)}`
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
            const logs = await admin.fetch<PurchaseHistory[]>("/api/store/purchases/logs")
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

            expectStatus(await appSettings.update({
                ...appSettings.original,
                tokens: { enabled: false },
            }), 200)
            const purchases = new ProductPurchaseWorkflow(paymentProviderConfig)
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

})

describe("Provider-originated payment adjustments", () => {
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
                    provider = { id: "stripe", sessionId: ${JSON.stringify(sessionId)} },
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
            await new PaymentManager(paymentProviderConfig).recordPaymentEvent(confirmation, checkoutId)
            const adjustments = new PaymentAdjustmentManager(paymentProviderConfig)
            await adjustments.recordCheckoutAdjustment(checkoutId, event, resource)
            await adjustments.recordCheckoutAdjustment(checkoutId, event, resource)
            await new ProductPurchaseWorkflow(paymentProviderConfig).fulfillCheckout(checkout)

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
                FROM purchaseHistory
                WHERE target = ${recordSql(adjustment!.id)}
            `)
            expect(adjustmentHistory?.map(entry => entry.action)).toEqual(["payment.adjustment.debited"])
            expect(adjustmentHistory?.[0]?.details.tokens).toBe(1024)
        }
        finally {
            await admin.query(`
                DELETE purchaseHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentEvent WHERE checkout = ${checkoutRecord};
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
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
                    provider = { id: "stripe", sessionId: ${JSON.stringify(sessionId)} },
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
            await new PaymentManager(paymentProviderConfig).recordPaymentEvent(confirmation, checkoutId)
            const adjustments = new PaymentAdjustmentManager(paymentProviderConfig)
            await adjustments.recordCheckoutAdjustment(checkoutId, event, resource)
            const purchases = new ProductPurchaseWorkflow(paymentProviderConfig)
            await purchases.fulfillCheckout(checkout)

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

            await adjustments.resolveWithoutDebit(review!.id, admin.user.id)
            await purchases.fulfillCheckout(checkout)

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
                DELETE purchaseHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentEvent WHERE checkout = ${checkoutRecord};
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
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
        const paymentManager = new PaymentManager(paymentProviderConfig)
        const subscriptionService = new SubscriptionService(paymentProviderConfig)
        const adjustmentService = new PaymentAdjustmentService(paymentProviderConfig)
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
            await subscriptionService.processConfirmation(checkoutConfirmation, checkout)

            const adjustmentConfirmation: PaymentConfirmation = {
                event: adjustmentEvent,
                action: { type: "payment.adjustment" },
                resource: adjustmentResource,
            }
            await paymentManager.recordPaymentEvent(adjustmentConfirmation)
            await adjustmentService.processProviderConfirmation(adjustmentConfirmation)
            const [[missingInvoice]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            expect(missingInvoice).toBeUndefined()

            await subscriptionService.processConfirmation(makeInvoiceConfirmation({
                checkoutId,
                eventId: `evt_invoice_paid_${uniqueTestId(12)}`,
                eventType: "v1.invoice.paid",
                invoiceId,
                paidAt: periodStart + 100,
                periodStart,
                periodEnd,
                status: "paid",
                subscriptionId,
            }))
            const [[invoice]] = await admin.query<{ id: string }[][]>(`
                SELECT id
                FROM subscriptionInvoice
                WHERE provider.invoiceId = ${JSON.stringify(invoiceId)}
                LIMIT 1
            `)
            if (!invoice) throw new Error("Invoice adjustment test invoice was not created.")

            await admin.query(`UPDATE ${userRecord} SET tokens = 512;`)
            await adjustmentService.reconcileProviderInvoice(invoiceId)
            await adjustmentService.reconcileProviderInvoice(invoiceId)

            const reviews = await admin.fetch<PaymentAdjustmentReview[]>("/api/admin/payments/adjustments")
            const review = reviews.find(item => item.target === invoice.id)
            expect(review).toMatchObject({
                targetType: "subscriptionInvoice",
                creditedTokens: 1024,
                reason: "insufficient_balance",
                eventIds: [adjustmentEvent.id],
            })
            if (!review) throw new Error("Out-of-order invoice refund was not added to admin review.")
            const adjustmentId = extractId(review.id)
            if (!adjustmentId) throw new Error("Invoice adjustment has an invalid record ID.")

            await admin.query(`UPDATE ${userRecord} SET tokens = 1024;`)
            expectStatus(await admin.fetchRaw(`/api/admin/payments/adjustments/${adjustmentId}/debit`, { method: "POST" }), 204)
            await adjustmentService.reconcileProviderInvoice(invoiceId)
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
                DELETE purchaseHistory WHERE target = ${checkoutRecord}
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
                DELETE paymentEvent WHERE checkout = ${checkoutRecord}
                    OR resource.invoiceId = ${JSON.stringify(invoiceId)};
                DELETE paymentAdjustment WHERE target IN (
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
        const paymentManager = new PaymentManager(paymentProviderConfig)
        const adjustments = new PaymentAdjustmentManager(paymentProviderConfig)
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
                    provider = { id: "stripe", sessionId: ${JSON.stringify(debitSessionId)} },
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
            await paymentManager.recordPaymentEvent({
                event: partialEvent,
                action: { type: "payment.adjustment" },
                providerSessionId: debitSessionId,
                resource: partialResource,
            }, debitCheckoutId)
            await adjustments.recordCheckoutAdjustment(debitCheckoutId, partialEvent, partialResource)

            const reviews = await admin.fetch<PaymentAdjustmentReview[]>("/api/admin/payments/adjustments")
            const debitReview = reviews.find(review => review.target === debitCheckoutId)
            expect(debitReview).toMatchObject({
                creditedTokens: 1024,
                pendingTokens: 2048,
                reason: "partial_refund",
            })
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
                FROM purchaseHistory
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
                    provider = { id: "stripe", sessionId: ${JSON.stringify(resolveSessionId)} },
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
            await paymentManager.recordPaymentEvent(disputeConfirmation, resolveCheckoutId)
            const [[resolveCheckout]] = await admin.query<Checkout[][]>(`
                    SELECT id, user, provider, mode, items, status, total, currency,
                        expiresAt, completedAt, createdAt, updatedAt
                    FROM checkout
                    WHERE id = ${recordSql(resolveCheckoutId)}
                    LIMIT 1
            `)
            if (!resolveCheckout) throw new Error("Admin dispute test checkout was not created.")
            await new PaymentAdjustmentService(paymentProviderConfig)
                    .processProviderConfirmation(disputeConfirmation, resolveCheckout)

            const updatedReviews = await admin.fetch<PaymentAdjustmentReview[]>("/api/admin/payments/adjustments")
            const resolveReview = updatedReviews.find(review => review.target === resolveCheckoutId)
            expect(resolveReview).toMatchObject({ kind: "dispute", creditedTokens: 1024 })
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
                FROM purchaseHistory
                WHERE target = ${recordSql(resolveReview.id)}
            `)
            expect(resolutionHistory?.map(entry => entry.action)).toEqual(["payment.adjustment.resolved"])
            expect(resolutionHistory?.[0]?.details.resolution).toBe("admin_no_debit")

            await admin.query(`UPDATE ${userRecord} SET tokens = 1024;`)
            await paymentManager.recordPaymentEvent(fullRefundConfirmation, resolveCheckoutId)
            await new PaymentAdjustmentService(paymentProviderConfig)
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
                FROM purchaseHistory
                WHERE target = ${recordSql(resolveReview.id)}
            `)
            expect(reprocessedHistory?.map(entry => entry.action).sort()).toEqual([
                "payment.adjustment.debited",
                "payment.adjustment.resolved",
            ])
        }
        finally {
            await admin.query(`
                DELETE purchaseHistory WHERE target IN [${checkoutSql}]
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target IN [${checkoutSql}]);
                DELETE paymentEvent WHERE checkout IN [${checkoutSql}];
                DELETE paymentAdjustment WHERE target IN [${checkoutSql}];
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
        const manager = new PaymentManager(paymentProviderConfig)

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
                SELECT target, action FROM purchaseHistory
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
                DELETE purchaseHistory WHERE target IN [${checkoutSql}];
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
        const service = new SubscriptionService(paymentProviderConfig)
        const paymentManager = new PaymentManager(paymentProviderConfig)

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
            await service.processConfirmation(checkoutConfirmation, checkout)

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

            expectStatus(await appSettings.update({
                ...appSettings.original,
                tokens: { enabled: false },
            }), 200)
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
            const [[localSubscription]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            if (!localSubscription) throw new Error("Membership subscription was not created.")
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
            const [checkoutAudit] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM purchaseHistory WHERE target = ${checkoutRecord}
            `)
            const [subscriptionAudit] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM purchaseHistory WHERE target = ${recordSql(localSubscription.id)}
            `)
            const [invoiceAudit] = await admin.query<{ action: string }[][]>(`
                SELECT action FROM purchaseHistory WHERE target = ${recordSql(invoice.id)}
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
            await service.processConfirmation({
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

            const membershipHistory = await account.fetch<MembershipHistoryItem[]>("/api/store/subscriptions/history")
            expect(membershipHistory).toHaveLength(1)
            expect(membershipHistory[0]).toMatchObject({
                id: localSubscription.id,
                status: "active",
                currency: "cad",
                offer: {
                    name: "Community membership",
                    interval: "month",
                    tier: "community",
                },
            })
            expect(membershipHistory[0]).not.toHaveProperty("invoices")
            expectStatus(await fetch("/api/store/subscriptions/history"), 401, "unauthenticated membership history")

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
            await expect(service.processConfirmation(makeInvoiceConfirmation({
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
            const [[accountAfterInvalidReplay]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            expect(accountAfterInvalidReplay?.tokens).toBe(1_280)
        }
        finally {
            await admin.query(`
                DELETE purchaseHistory WHERE target = ${checkoutRecord}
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
                DELETE purchaseHistory WHERE target = ${otherCheckoutRecord}
                    OR target IN (SELECT VALUE id FROM subscription WHERE checkout = ${otherCheckoutRecord});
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
        const service = new SubscriptionService(paymentProviderConfig)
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
            await service.cleanupExpired()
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
            await service.processConfirmation(cancellationScheduled)
            await service.processConfirmation({
                ...cancellationScheduled,
                event: { ...cancellationScheduled.event, id: `evt_subscription_scheduled_replay_${uniqueTestId(12)}` },
            })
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

            const [[localSubscription]] = await admin.query<{ id: string }[][]>(`
                SELECT id FROM subscription WHERE checkout = ${checkoutRecord} LIMIT 1
            `)
            if (!localSubscription) throw new Error("Membership test subscription was not created.")
            const [membershipAudit] = await admin.query<{
                action: string
                details: { from?: string, to?: string }
            }[][]>(`
                SELECT action, details FROM purchaseHistory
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
            await expect(service.processConfirmation({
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
                DELETE purchaseHistory WHERE target = ${checkoutRecord}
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

describe("Stripe webhook validation", () => {
    it("rejects webhook requests without a Stripe signature", async () => {
        const response = await fetch("/api/webhooks/stripe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        })
        expectStatus(response, 400)
    })
})

describe("Application-initiated payment adjustments", () => {
    testWithSettings("reserves credited tokens before refund and finalizes without a second debit", async ({ temporaryAccounts }) => {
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
                    provider = { id: "stripe", sessionId: ${JSON.stringify(sessionId)} },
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

            const refunds = new RefundManager(paymentProviderConfig)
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

            const [[finalWallet]] = await admin.query<{ tokens: number }[][]>(`
                SELECT tokens FROM user WHERE id = ${userRecord} LIMIT 1
            `)
            const [[checkout]] = await admin.query<Checkout[][]>(`
                SELECT id, user, provider, mode, items, status, total, currency,
                    expiresAt, completedAt, createdAt, updatedAt
                FROM checkout WHERE id = ${checkoutRecord} LIMIT 1
            `)
            const [[storedOperation]] = await admin.query<{ status: string, providerResourceId: string }[][]>(`
                SELECT status, providerResourceId
                FROM paymentAdjustment
                WHERE id = ${recordSql(operation.id)}
                LIMIT 1
            `)

            expect(finalWallet?.tokens).toBe(0)
            expect(checkout?.items.map(item => item.status)).toEqual(["fulfilled", "canceled"])
            expect(storedOperation?.status).toBe("completed")
        }
        finally {
            await admin.query(`
                DELETE purchaseHistory WHERE target = ${checkoutRecord}
                    OR target IN (SELECT VALUE id FROM paymentAdjustment WHERE target = ${checkoutRecord});
                DELETE paymentAdjustment WHERE target = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })
})
