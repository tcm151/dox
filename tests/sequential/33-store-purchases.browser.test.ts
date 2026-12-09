import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

test("limits Store checkout recovery to token purchases and shows membership receipts accurately", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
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
                type: "tokens",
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
                type: "tokens",
                status: "pending",
            }],
            status: "failed",
            total: 500,
            currency: "cad",
            createdAt: "2026-12-06T11:00:00.000Z",
            updatedAt: "2026-12-06T11:00:00.000Z",
        },
    ]
    const membershipCheckout = (id: string, name: string, status: "complete" | "open" | "failed", sessionId: string) => ({
        id,
        user: "user:developer",
        provider: { id: "stripe", sessionId },
        mode: "subscription",
        items: [{
            name,
            price: 500,
            quantity: 1,
            product: "product:community-membership",
            type: "membership",
            fulfillment: { tier: "member" },
            subscription: { interval: "month" },
            status: "pending",
        }],
        status,
        total: 500,
        currency: "cad",
        createdAt: "2026-12-06T10:00:00.000Z",
        updatedAt: "2026-12-06T10:00:00.000Z",
    })
    checkouts.push(
        membershipCheckout("checkout:complete-membership", "Community Membership", "complete", "cs_test_membership"),
        membershipCheckout("checkout:open-membership", "Open Membership", "open", "cs_test_open_membership"),
        membershipCheckout("checkout:failed-membership", "Failed Membership", "failed", "cs_test_failed_membership"),
    )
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
            tokens: { enabled: false },
            payments: {
                ...original.payments,
                checkout: { enabled: false },
                store: { enabled: false },
                products: { enabled: false },
                subscriptions: { enabled: false },
            },
        })
        await page.goto("/store/purchases")

        const history = page.locator("ol")
        const completeMembership = history.locator("li.purchase").filter({ hasText: "Community Membership" })
        const openMembership = history.locator("li.purchase").filter({ hasText: "Open Membership" })
        const failedMembership = history.locator("li.purchase").filter({ hasText: "Failed Membership" })
        await expect(completeMembership.getByText("credit pending", { exact: true })).toHaveCount(0)
        await expect(openMembership.getByRole("button")).toHaveCount(0)
        await expect(failedMembership.getByRole("button")).toHaveCount(0)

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

        await page.goto("/store/purchases?checkout=success&mode=subscription&session_id=cs_test_membership")
        await expect(page.locator("p[role='status']")).toContainText("Membership benefits are tracked separately")
    }
    finally {
        await updateSettings(original)
    }
})
