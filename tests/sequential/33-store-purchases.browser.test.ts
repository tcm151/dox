import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

test("refreshes purchase history and the current profile from Purchase History", async ({ authenticatedPage: page }) => {
    const paths = ["/api/profile", "/api/store/purchases", "/api/store/subscriptions/history"]
    const requestCounts = new Map(paths.map(path => [path, 0]))

    await page.route(url => paths.includes(url.pathname), async route => {
        const path = new URL(route.request().url()).pathname
        requestCounts.set(path, (requestCounts.get(path) ?? 0) + 1)
        await route.continue()
    })

    await page.goto("/store/purchases")
    const initialRequestCounts = new Map(requestCounts)
    const refreshedResponses = paths.map(path => page.waitForResponse(response => {
        return new URL(response.url()).pathname === path
            && (requestCounts.get(path) ?? 0) > (initialRequestCounts.get(path) ?? 0)
    }))

    await page.getByRole("button", { name: "Refresh" }).click()
    await Promise.all(refreshedResponses)
})

test("supports product and membership checkout recovery and shows membership receipts accurately", async ({ authenticatedPage: page, authenticatedSession, apiUrl, databaseQuery }) => {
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
            provider: { sessionId: "cs_test_open_token" },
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
            provider: {},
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
        {
            id: "checkout:expired-token",
            user: "user:developer",
            provider: { sessionId: "cs_test_expired_token" },
            mode: "payment",
            items: [{
                name: "Expired Token Pack",
                price: 500,
                quantity: 1,
                product: "product:token_package_1_v1",
                type: "tokens",
                status: "pending",
            }],
            status: "expired",
            total: 500,
            currency: "cad",
            createdAt: "2026-12-06T10:30:00.000Z",
            updatedAt: "2026-12-06T10:30:00.000Z",
        },
    ]
    const membershipCheckout = (id: string, name: string, status: "complete" | "open" | "failed", sessionId: string) => ({
        id,
        user: "user:developer",
        provider: status === "complete" ? { sessionId, subscriptionId: "sub_test_membership" } : { sessionId },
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
    let checkoutActionRequest: { checkoutId: string } | undefined

    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        if (route.request().method() === "GET") {
            await route.fulfill({ json: checkouts })
            return
        }
        await route.continue()
    })
    await page.route(url => url.pathname === "/api/store/purchases/resume"
        || url.pathname === "/api/store/purchases/retry"
        || /^\/api\/store\/purchases\/[^/]+\/expire$/.test(url.pathname), async route => {
        checkoutActionPath = new URL(route.request().url()).pathname
        const expiring = checkoutActionPath.endsWith("/expire")
        checkoutActionRequest = expiring ? undefined : route.request().postDataJSON()
        if (expiring) {
            await route.fulfill({ json: { status: "awaiting_provider_event" } })
            return
        }
        const retrying = checkoutActionPath.endsWith("/retry")
        await route.fulfill({
            json: {
                status: "redirect",
                mode: checkoutActionRequest?.checkoutId.includes("membership") ? "subscription" : "payment",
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
                checkout: { enabled: false },
                store: { enabled: false },
                products: { enabled: false },
                subscriptions: { enabled: false },
            },
        })
        const tokenSettings = await databaseQuery(
            authenticatedSession.accessToken,
            "UPDATE appSettings:default SET tokens.enabled = false;",
        )
        expect(tokenSettings.ok()).toBe(true)
        await page.goto("/store/purchases")

        const actionableHistory = page.locator('.purchase-group[data-group="actionable"]')
        const resolvedHistory = page.locator('.purchase-group[data-group="resolved"]')
        const completeMembership = resolvedHistory.locator("li.purchase").filter({ hasText: "Community Membership" })
        const expiredToken = resolvedHistory.locator("li.purchase").filter({ hasText: "Expired Token Pack" })
        const openMembership = actionableHistory.locator("li.purchase").filter({ hasText: "Open Membership" })
        const failedMembership = actionableHistory.locator("li.purchase").filter({ hasText: "Failed Membership" })
        await expect(actionableHistory).toBeVisible()
        await expect(resolvedHistory).toBeVisible()
        await expect(completeMembership.getByText("credit pending", { exact: true })).toHaveCount(0)
        await expect(expiredToken).toBeVisible()
        await expect(expiredToken.getByRole("button", { name: /^Retry checkout/ })).toHaveCount(0)
        await expect(openMembership.locator(":scope > .purchase-info")).toBeVisible()
        await expect(openMembership.locator(":scope > .purchase-actions")).toBeVisible()
        await expect(openMembership.getByRole("button", { name: "Resume checkout checkout:open-membership" })).toBeVisible()
        await openMembership.getByRole("button", { name: "Resume checkout checkout:open-membership" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/resume")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:open-membership" })
        await expect(page).toHaveURL("https://checkout.example.test/resumed")

        await page.goto("/store/purchases")
        await expect(failedMembership.getByRole("button", { name: "Retry checkout checkout:failed-membership" })).toBeVisible()
        await failedMembership.getByRole("button", { name: "Retry checkout checkout:failed-membership" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/retry")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:failed-membership" })
        await expect(page).toHaveURL("https://checkout.example.test/retried")

        await page.goto("/store/purchases")
        const currentActionableHistory = page.locator('.purchase-group[data-group="actionable"]')
        await expect(currentActionableHistory.getByRole("button", { name: "Retry checkout checkout:failed-token" })).toBeVisible()
        await currentActionableHistory.getByRole("button", { name: "Retry checkout checkout:failed-token" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/retry")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:failed-token" })
        await expect(page).toHaveURL("https://checkout.example.test/retried")

        await page.goto("/store/purchases")
        await page.locator("ol").getByRole("button", { name: "Resume checkout checkout:open-token" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/resume")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:open-token" })
        await expect(page).toHaveURL("https://checkout.example.test/resumed")

        await page.goto("/store/purchases")
        const openMembershipForCancel = page.locator('.purchase-group[data-group="actionable"]')
            .locator("li.purchase")
            .filter({ hasText: "Open Membership" })
        page.once("dialog", async dialog => await dialog.accept())
        await openMembershipForCancel.getByRole("button", { name: "Cancel checkout checkout:open-membership" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/open-membership/expire")
        expect(checkoutActionRequest).toBeUndefined()
        await expect(openMembershipForCancel.getByRole("status")).toContainText("Waiting for the signed provider event")
        await expect(openMembershipForCancel.getByRole("button", { name: "Resume checkout checkout:open-membership" })).toHaveCount(0)
        await expect(openMembershipForCancel.getByRole("button", { name: "Cancel checkout checkout:open-membership" })).toHaveCount(0)

        const openTokenForCancel = page.locator('.purchase-group[data-group="actionable"]')
            .locator("li.purchase")
            .filter({ hasText: "open" })
            .filter({ hasText: "1,024 tokens" })
        page.once("dialog", async dialog => await dialog.accept())
        await openTokenForCancel.getByRole("button", { name: "Cancel checkout checkout:open-token" }).click()
        expect(checkoutActionPath).toBe("/api/store/purchases/open-token/expire")
        await expect(openTokenForCancel.getByRole("status")).toContainText("Waiting for the signed provider event")

        await page.goto("/store/purchases?checkout=success&mode=subscription&session_id=cs_test_membership")
        await expect(page.getByText("Membership benefits are tracked separately")).toBeVisible()
    }
    finally {
        await updateSettings(original)
    }
})

test("requests eligible one-time Checkout refunds from purchase history", async ({ authenticatedPage: page }) => {
    let refundStatus: string | undefined
    let refundRequest: { path: string, method: string } | undefined
    const checkout = {
        id: "checkout:browserRefund",
        user: "user:developer",
        provider: { sessionId: "cs_test_browser_refund" },
        mode: "payment",
        items: [{
            name: "1,024 tokens",
            price: 500,
            quantity: 1,
            product: "product:token-package-1",
            type: "tokens",
            fulfillment: { tokens: 1024 },
            status: "fulfilled",
        }],
        status: "complete",
        total: 500,
        currency: "cad",
        completedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
    }

    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        await route.fulfill({ json: [{ ...checkout, refundStatus }] })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/purchases/browserRefund/refund", async route => {
        refundRequest = {
            path: new URL(route.request().url()).pathname,
            method: route.request().method(),
        }
        refundStatus = "completed"
        await route.fulfill({
            json: {
                id: "paymentAdjustment:browserRefund",
                kind: "voluntary_refund",
                status: "completed",
                target: checkout.id,
                targetType: "checkout",
                owner: { id: checkout.user, name: "Developer", tokens: 0 },
                amount: checkout.total,
                currency: checkout.currency,
                reservedTokens: 1024,
            },
        })
    })

    await page.goto("/store/purchases")
    const purchase = page.locator("li.purchase").filter({ hasText: "1,024 tokens" })
    await expect(purchase.getByText("$5.00", { exact: true })).toBeVisible()
    await expect(purchase).not.toContainText("CAD")
    await expect(purchase.getByRole("button", { name: `Request refund for ${checkout.id}` })).toBeVisible()
    await purchase.getByRole("button", { name: `Request refund for ${checkout.id}` }).click()

    await expect(purchase.getByText("refunded", { exact: true })).toBeVisible()
    await expect(purchase.getByText("refund completed", { exact: true })).toHaveCount(0)
    expect(refundRequest).toEqual({
        path: "/api/store/purchases/browserRefund/refund",
        method: "POST",
    })
})
