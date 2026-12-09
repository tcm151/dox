import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

test("builds a multi-package cart and starts checkout only after receiving its URL", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    test.setTimeout(60_000)
    const headers = { Authorization: authenticatedSession.accessToken }
    const response = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(response.ok()).toBe(true)
    const original = await response.json() as AppSettings
    const settingsId = extractId(original.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const updateSettings = async (settings: AppSettings) => {
        const update = await page.request.post(apiUrl(`/api/admin/settings/${settingsId}/update`), {
            headers,
            data: settings,
        })
        expect(update.ok()).toBe(true)
    }

    const checkoutRequests: unknown[] = []
    let checkoutAttempts = 0
    await page.route(url => url.pathname === "/api/store/products", async route => {
        await route.fulfill({
            json: {
                currency: "cad",
                offers: [
                    { id: "product:browser-token-1", type: "tokens", status: "active", key: "browser-token-1", version: 1, name: "1,024 tokens", price: 500, billing: { mode: "payment" }, fulfillment: { tokens: 1024 }, createdAt: "2026-12-06T00:00:00.000Z" },
                    { id: "product:browser-token-2", type: "tokens", status: "active", key: "browser-token-2", version: 1, name: "2,048 tokens", price: 1000, billing: { mode: "payment" }, fulfillment: { tokens: 2048 }, createdAt: "2026-12-06T00:00:00.000Z" },
                    { id: "product:browser-token-5", type: "tokens", status: "active", key: "browser-token-5", version: 1, name: "5,120 tokens", price: 2500, billing: { mode: "payment" }, fulfillment: { tokens: 5120 }, createdAt: "2026-12-06T00:00:00.000Z" },
                    { id: "product:browser-token-10", type: "tokens", status: "active", key: "browser-token-10", version: 1, name: "10,240 tokens", price: 5000, billing: { mode: "payment" }, fulfillment: { tokens: 10240 }, createdAt: "2026-12-06T00:00:00.000Z" },
                ],
            },
        })
    })
    await page.route(url => url.pathname === "/api/store/checkout", async route => {
        checkoutRequests.push(route.request().postDataJSON())
        checkoutAttempts++
        if (checkoutAttempts === 1) {
            await route.fulfill({ status: 503, json: { statusCode: 503, statusMessage: "Temporary test failure." } })
            return
        }
        await route.fulfill({ json: { id: "cs_test_cart", url: "https://checkout.example.test/cart" } })
    })
    await page.route("https://checkout.example.test/**", async route => {
        await route.fulfill({ contentType: "text/html", body: "Store Checkout" })
    })

    try {
        await updateSettings({
            ...original,
            tokens: { enabled: true },
            payments: {
                ...original.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                products: { enabled: true },
            },
        })
        await page.goto("/store/offers")

        await expect(page.getByRole("heading", { name: "Store" })).toBeVisible()
        const offers = page.getByRole("list", { name: "Token offers" }).getByRole("listitem")
        const expectedOffers = [
            { price: "$5.00", tokens: "1,024" },
            { price: "$10.00", tokens: "2,048" },
            { price: "$25.00", tokens: "5,120" },
            { price: "$50.00", tokens: "10,240" },
        ]

        await expect(offers).toHaveCount(expectedOffers.length)
        for (const [index, expected] of expectedOffers.entries()) {
            await expect(offers.nth(index)).toContainText(expected.price)
            await expect(offers.nth(index)).toContainText(expected.tokens)
        }

        await offers.nth(0).getByRole("button", { name: /Add 1,024 tokens to cart for/ }).click()
        await offers.nth(1).getByRole("button", { name: "Add 2,048 tokens to cart", exact: true }).click()
        await offers.nth(1).getByRole("button", { name: "Add 2,048 tokens to cart", exact: true }).click()
        const cartTab = page.getByRole("link", { name: "Cart", exact: true })
        await expect(cartTab.locator(".icon-count-badge")).toHaveText("3")
        await cartTab.click()
        await expect(page).toHaveURL(/\/store\/cart$/)

        const cartItems = page.getByRole("list", { name: "Cart items" }).getByRole("listitem")
        await expect(cartItems).toHaveCount(2)
        await expect(cartItems.nth(1)).toContainText("Quantity: 2")
        await page.reload()
        await expect(cartItems.nth(1)).toContainText("Quantity: 2")

        await page.getByRole("button", { name: "Proceed to Checkout" }).click()
        await expect(page.getByRole("button", { name: "Proceed to Checkout" })).toBeEnabled()
        await expect(cartItems).toHaveCount(2)
        expect(checkoutRequests).toEqual([{
            items: [
                { product: "product:browser-token-1", quantity: 1 },
                { product: "product:browser-token-2", quantity: 2 },
            ],
        }])

        await page.getByRole("button", { name: "Proceed to Checkout" }).click()
        await expect(page).toHaveURL("https://checkout.example.test/cart")
        expect(checkoutRequests).toHaveLength(2)
        await page.goto("/store/cart")
        await expect(page.getByText("Your cart is empty.")).toBeVisible()
        await expect(page.getByRole("link", { name: "Cart", exact: true }).locator(".icon-count-badge")).toHaveCount(0)

        await page.getByRole("link", { name: "Receipts" }).click()
        await expect(page).toHaveURL(/\/store\/purchases$/)
        await expect(page.getByRole("heading", { name: "Purchase History" })).toBeVisible()

        await page.locator('a[href="/store/offers"]').click()
        await expect(page).toHaveURL(/\/store\/offers$/)
        await expect(page.getByRole("heading", { name: "Referrals" })).toBeVisible()
        await expect(page.getByRole("button", { name: "Copy Link" })).toBeVisible()
        await expect(page.getByRole("link", { name: "Referrals", exact: true })).toHaveCount(0)

        await page.goto("/store/referrals")
        await expect(page).toHaveURL(/\/store\/offers$/)
        await expect(page.getByRole("heading", { name: "Referrals" })).toBeVisible()

        await updateSettings({
            ...original,
            tokens: { enabled: false },
            payments: {
                ...original.payments,
                checkout: { enabled: false },
                store: { enabled: false },
                products: { enabled: false },
                subscriptions: { enabled: false },
            },
        })
        await page.goto("/store/offers")
        await expect(page).toHaveURL(/\/store\/purchases$/)
        await expect(page.getByRole("link", { name: "Receipts" })).toBeVisible()
        await expect(page.locator('a[href="/store/adjustments"]')).toBeVisible()
        await expect(page.locator('a[href="/store/offers"]')).toHaveCount(0)
    }
    finally {
        await updateSettings(original)
    }
})

