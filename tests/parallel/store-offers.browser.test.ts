import { expect, mockTokenStoreSettings, test } from "../utils/browser-fixtures"

test("refreshes the current profile from Store Offers", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const refreshedTokens = authenticatedSession.user.tokens + 12_345
    let refreshProfile = false
    let profileRefreshRequests = 0

    await mockTokenStoreSettings(page, apiUrl, authenticatedSession.accessToken, false)
    await page.route(url => url.pathname === "/api/profile", async route => {
        if (!refreshProfile) {
            await route.continue()
            return
        }

        profileRefreshRequests++
        const response = await route.fetch()
        const profile = await response.json() as typeof authenticatedSession.user
        await route.fulfill({ response, json: { ...profile, tokens: refreshedTokens } })
    })

    await page.goto("/store/offers")
    refreshProfile = true
    await page.getByRole("button", { name: "Refresh" }).click()
    await expect(page.getByText(String(refreshedTokens), { exact: true })).toBeVisible()
    expect(profileRefreshRequests).toBe(1)
})

test("disables membership checkout while the user has an active membership", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const response = await page.request.get(apiUrl("/api/settings/default"), {
        headers: { Authorization: authenticatedSession.accessToken },
    })
    expect(response.ok()).toBe(true)
    const original = await response.json()

    await page.route(url => url.pathname === "/api/settings/default", route => route.fulfill({
        json: {
            ...original,
            tokens: { ...original.tokens, enabled: true },
            payments: {
                ...original.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                products: { enabled: false },
                subscriptions: { enabled: true },
            },
        },
    }))
    await page.route(url => url.pathname === "/api/store/subscriptions", route => route.fulfill({
        json: {
            currency: "cad",
            offers: [{
                id: "product:browser-membership-basic",
                type: "membership",
                status: "active",
                key: "browser-membership-basic",
                version: 1,
                name: "Basic",
                price: 500,
                billing: { mode: "subscription", interval: "month" },
                fulfillment: { tier: "basic" },
                createdAt: "2026-12-06T00:00:00.000Z",
            }, {
                id: "product:browser-membership-supporter",
                type: "membership",
                status: "active",
                key: "browser-membership-supporter",
                version: 1,
                name: "Supporter",
                price: 1_000,
                billing: { mode: "subscription", interval: "month" },
                fulfillment: { tier: "supporter" },
                createdAt: "2026-12-06T00:00:00.000Z",
            }],
        },
    }))
    await page.route(url => url.pathname === "/api/store/subscriptions/history", route => route.fulfill({
        json: [{
            id: "subscription:browser-active-membership",
            status: "active",
            expiresAt: "2030-02-01T00:00:00.000Z",
            cancelAtExpiry: false,
            currency: "cad",
            latestInvoiceId: null,
            adjustments: [],
            offer: { name: "Basic", price: 500, interval: "month" },
            invoices: [],
        }],
    }))

    await page.goto("/store/offers")

    await expect(page.getByText("You already have an active membership. New membership checkout is unavailable.", { exact: true })).toBeVisible()
    const checkoutButtons = page.getByRole("list", { name: "Membership offers" }).getByRole("button", { name: "Continue to Checkout" })
    await expect(checkoutButtons).toHaveCount(2)
    await expect(checkoutButtons.nth(0)).toBeDisabled()
    await expect(checkoutButtons.nth(1)).toBeDisabled()
})
