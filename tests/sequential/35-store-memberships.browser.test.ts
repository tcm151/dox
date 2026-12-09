import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import type { MembershipHistoryItem } from "../../shared/types/memberships"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"

const membershipHistory: MembershipHistoryItem[] = [{
    id: "subscription:browser-membership",
    status: "active",
    startsAt: "2030-01-01T00:00:00.000Z",
    expiresAt: "2030-02-01T00:00:00.000Z",
    cancelAtExpiry: false,
    createdAt: "2030-01-01T00:00:00.000Z",
    currency: "cad",
    offer: {
        name: "Community Membership",
        price: 500,
        quantity: 1,
        interval: "month",
        tier: "member",
    },
}]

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
            tokens: { enabled: true },
            payments: {
                ...original.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                subscriptions: { enabled: true },
            },
        })
        await page.goto("/store/subscriptions")

        await expect(page.getByRole("heading", { name: "Membership", exact: true })).toBeVisible()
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

test("shows basic verified membership details in purchase history", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({ json: membershipHistory })
    })

    await page.goto("/store/purchases")

    await expect(page.getByRole("heading", { name: "Membership history" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Community Membership", exact: true })).toBeVisible()
    await expect(page.getByText("active", { exact: true })).toBeVisible()
    await expect(page.getByText("Membership active through")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Invoice history" })).toHaveCount(0)
})

test("shows an active membership badge on a public user profile", async ({ authenticatedPage: page, authenticatedSession, databaseQuery }) => {
    const id = uniqueTestId(12)
    const userId = `user:memberProfile${id}`
    const checkoutId = `checkout:memberProfile${id}`
    const subscriptionId = `subscription:memberProfile${id}`
    const name = `MemberProfile${id}`
    const authorization = authenticatedSession.accessToken

    try {
        const createResponse = await databaseQuery(authorization, `
            CREATE ONLY ${userId} SET name = ${JSON.stringify(name)};
            CREATE userSettings SET user = ${userId}, privacy = { profile: "public" };
            CREATE ONLY ${checkoutId} SET
                user = ${userId},
                provider = { id: "stripe" },
                mode = "subscription",
                items = [{ name: "Community Membership", price: 500, quantity: 1 }],
                status = "complete",
                currency = "cad";
            CREATE ONLY ${subscriptionId} SET
                checkout = ${checkoutId},
                status = "active",
                startsAt = time::from_unix(1893456000),
                expiresAt = time::from_unix(1896134400);
        `)
        expect(createResponse.ok()).toBe(true)

        await page.goto(`/user/${extractId(userId)}`)

        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
        await expect(page.getByText("Member", { exact: true })).toBeVisible()
    }
    finally {
        const cleanupResponse = await databaseQuery(authorization, `
            DELETE ${subscriptionId};
            DELETE ${checkoutId};
            DELETE userSettings WHERE user = ${userId};
            DELETE ${userId};
        `)
        expect(cleanupResponse.ok()).toBe(true)
    }
})
