import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

test("redirects signed-out visitors away from Store pages", async ({ page }) => {
    await page.goto("/store/offers")

    await expect(page).toHaveURL(/\/feed\/home$/)
    await expect(page.getByRole("heading", { name: "Store" })).toHaveCount(0)
})

test("directs visitors without the confirmed trait to account confirmation", async ({ page, authenticatedSession }) => {
    expect(authenticatedSession.user.traits).toContain("confirmed")
    await seedBrowserSession(page, {
        ...authenticatedSession,
        user: {
            ...authenticatedSession.user,
            traits: authenticatedSession.user.traits.filter(trait => trait !== "confirmed"),
        },
    })

    await page.goto("/store/purchases")

    await expect(page).toHaveURL(/\/profile\/misc$/)
    await expect(page.getByRole("heading", { name: "Store" })).toHaveCount(0)
})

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
            payments: {
                ...original.payments,
                checkout: { enabled: true },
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

        await page.getByRole("link", { name: "Purchases" }).click()
        await expect(page).toHaveURL(/\/store\/purchases$/)
        await expect(page.getByRole("heading", { name: "Purchase History" })).toBeVisible()

        await page.getByRole("link", { name: "Store", exact: true }).click()
        await expect(page).toHaveURL(/\/store\/offers$/)
        await expect(page.getByRole("heading", { name: "Referrals" })).toBeVisible()
        await expect(page.getByRole("button", { name: "Copy Link" })).toBeVisible()
        await expect(page.getByRole("link", { name: "Referrals", exact: true })).toHaveCount(0)

        await page.goto("/store/referrals")
        await expect(page).toHaveURL(/\/store\/offers$/)
        await expect(page.getByRole("heading", { name: "Referrals" })).toBeVisible()
    }
    finally {
        await updateSettings(original)
    }
})

test("resumes and retries Store token checkouts", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const headers = { Authorization: authenticatedSession.accessToken }
    const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(settingsResponse.ok()).toBe(true)
    const original = await settingsResponse.json() as AppSettings
    const settingsId = extractId(original.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const updateSettings = async (settings: AppSettings) => {
        const update = await page.request.post(apiUrl(`/api/admin/settings/${settingsId}/update`), {
            headers,
            data: settings,
        })
        expect(update.ok()).toBe(true)
    }

    const checkouts = [
        {
            id: "checkout:open-token",
            user: "user:developer",
            provider: { id: "stripe", sessionId: "cs_test_open_token" },
            mode: "payment",
            items: [{
                name: "1,024 tokens",
                price: 500,
                quantity: 1,
                product: "product:token_package_1_v1",
                status: "pending",
            }],
            status: "open",
            total: 500,
            currency: "cad",
            createdAt: "2026-12-06T12:00:00.000Z",
            updatedAt: "2026-12-06T12:00:00.000Z",
        },
        {
            id: "checkout:failed-token",
            user: "user:developer",
            provider: { id: "stripe" },
            mode: "payment",
            items: [{
                name: "1,024 tokens",
                price: 500,
                quantity: 1,
                product: "product:token_package_1_v1",
                status: "pending",
            }],
            status: "failed",
            total: 500,
            currency: "cad",
            createdAt: "2026-12-06T11:00:00.000Z",
            updatedAt: "2026-12-06T11:00:00.000Z",
        },
    ]
    let checkoutActionPath: string | undefined
    let checkoutActionRequest: unknown

    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        if (route.request().method() === "GET") {
            await route.fulfill({ json: checkouts })
            return
        }
        await route.continue()
    })
    await page.route(url => url.pathname === "/api/store/purchases/resume" || url.pathname === "/api/store/purchases/retry", async route => {
        checkoutActionPath = new URL(route.request().url()).pathname
        checkoutActionRequest = route.request().postDataJSON()
        const retrying = checkoutActionPath.endsWith("/retry")
        await route.fulfill({
            json: {
                status: "redirect",
                mode: "payment",
                url: `https://checkout.example.test/${retrying ? "retried" : "resumed"}`,
            },
        })
    })
    await page.route("https://checkout.example.test/**", async route => {
        await route.fulfill({ contentType: "text/html", body: "Store Checkout" })
    })

    try {
        await updateSettings({
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: true },
            },
        })
        await page.goto("/store/purchases")

        const history = page.locator("ol")
        await expect(history.getByRole("button", { name: "Retry checkout checkout:failed-token" })).toBeVisible()
        await history.getByRole("button", { name: "Retry checkout checkout:failed-token" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/retry")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:failed-token" })
        await expect(page).toHaveURL("https://checkout.example.test/retried")

        await page.goto("/store/purchases")
        await page.locator("ol").getByRole("button", { name: "Resume checkout checkout:open-token" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/resume")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:open-token" })
        await expect(page).toHaveURL("https://checkout.example.test/resumed")
    }
    finally {
        await updateSettings(original)
    }
})

test("shows membership offer terms and starts its mocked checkout", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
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
    await page.route(url => url.pathname === "/api/store/subscriptions", async route => {
        await route.fulfill({
            json: {
                currency: "cad",
                offers: [{
                    id: "product:browser-membership",
                    type: "membership",
                    status: "active",
                    key: "browser-membership",
                    version: 1,
                    name: "Community Membership",
                    price: 500,
                    billing: { mode: "subscription", interval: "month" },
                    fulfillment: { tier: "member" },
                    createdAt: "2026-12-06T00:00:00.000Z",
                }],
            },
        })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/checkout", async route => {
        checkoutRequests.push(route.request().postDataJSON())
        await route.fulfill({
            json: {
                id: "cs_test_membership",
                url: "https://checkout.example.test/membership",
            },
        })
    })
    await page.route("https://checkout.example.test/**", async route => {
        await route.fulfill({ contentType: "text/html", body: "Membership Checkout" })
    })

    try {
        await updateSettings({
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: true },
            },
        })
        await page.goto("/store/subscriptions")

        await expect(page.getByRole("heading", { name: "Membership", exact: true })).toBeVisible()
        await expect(page.getByText("Membership checkout is currently a test-mode foundation.")).toBeVisible()
        const offers = page.getByRole("list", { name: "Membership offers" }).getByRole("listitem")
        await expect(offers).toHaveCount(1)
        await expect(offers.first()).toContainText("Community Membership")
        await expect(offers.first()).toContainText("Tier: member")
        await expect(offers.first()).toContainText("$5.00 per month")

        await offers.getByRole("button", { name: "Continue to Checkout" }).click()
        await expect(page).toHaveURL("https://checkout.example.test/membership")
        expect(checkoutRequests).toEqual([{ product: "product:browser-membership" }])
    }
    finally {
        await updateSettings(original)
    }
})
