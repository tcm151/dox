import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"

test("shows expandable purchase logs in the Store Logs tab", async ({ authenticatedPage: page }) => {
    let requestCount = 0
    await page.route(url => url.pathname === "/api/store/purchases/logs", async route => {
        requestCount++
        await route.fulfill({
            json: [
                {
                    id: "paymentHistory:browser-log",
                    actor: { id: "user:developer", name: "developer", roles: ["developer"] },
                    target: "checkout:browser-log",
                    action: "tokens.credited",
                    details: { tokens: 1024, marker: "browser-log-detail" },
                    time: "2026-12-06T12:00:00.000Z",
                },
                {
                    id: "paymentHistory:browser-checkout",
                    actor: { id: "user:developer", name: "developer", roles: ["developer"] },
                    target: "checkout:browser-checkout",
                    action: "checkout.completed",
                    details: { from: "open", to: "complete" },
                    time: "2026-12-06T12:01:00.000Z",
                },
                {
                    id: "paymentHistory:browser-invoice",
                    actor: { id: "user:developer", name: "developer", roles: ["developer"] },
                    target: "subscriptionInvoice:browser-invoice",
                    action: "membership.invoice.paid",
                    details: { from: "failed", to: "paid" },
                    time: "2026-12-06T12:02:00.000Z",
                },
                {
                    id: "paymentHistory:browser-membership",
                    actor: { id: "user:developer", name: "developer", roles: ["developer"] },
                    target: "subscription:browser-membership",
                    action: "membership.status.changed",
                    details: { from: "pending", to: "active" },
                    time: "2026-12-06T12:03:00.000Z",
                },
            ],
        })
    })

    await page.goto("/store/logs")

    await expect(page).toHaveURL(/\/store\/logs$/)
    await expect(page.getByRole("link", { name: "Logs", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Payment Logs" })).toBeVisible()
    await expect(page.getByText("tokens.credited", { exact: true })).toBeVisible()
    await expect(page.getByText("checkout.completed", { exact: true })).toBeVisible()
    await expect(page.getByText("membership.invoice.paid", { exact: true })).toBeVisible()
    await expect(page.getByText("membership.status.changed", { exact: true })).toBeVisible()
    await expect(page.getByText("checkout:browser-log", { exact: true })).toHaveCount(0)
    expect(requestCount).toBe(1)

    await page.getByText("tokens.credited", { exact: true }).click()
    await expect(page.getByText("checkout:browser-log")).toBeVisible()
    await expect(page.getByText("browser-log-detail")).toBeVisible()

    const refreshResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/store/purchases/logs")
    await page.getByRole("button", { name: "Refresh" }).click()
    await refreshResponse
    expect(requestCount).toBe(2)
})

test("keeps the Store Logs tab restricted to admins", async ({ authenticatedPage: page, authenticatedSession }) => {
    await seedBrowserSession(page, {
        ...authenticatedSession,
        user: {
            ...authenticatedSession.user,
            roles: authenticatedSession.user.roles.filter(role => role !== "admin"),
        },
    })

    await page.goto("/store/logs")

    await expect(page).toHaveURL(/\/store\/purchases$/)
    await expect(page.getByRole("link", { name: "Logs", exact: true })).toHaveCount(0)
})

test("shows empty and error states when purchase logs cannot be loaded", async ({ authenticatedPage: page }) => {
    let response: "empty" | "unavailable" = "empty"
    await page.route(url => url.pathname === "/api/store/purchases/logs", async route => {
        if (response === "empty") {
            await route.fulfill({ json: [] })
        }
        else {
            await route.fulfill({ status: 503, json: { statusMessage: "Temporarily unavailable." } })
        }
    })

    await page.goto("/store/logs")
    const empty = page.getByRole("status").and(page.locator(".empty-state"))
    await expect(empty).toBeVisible()

    response = "unavailable"
    const failedRequest = page.waitForResponse(request =>
        new URL(request.url()).pathname === "/api/store/purchases/logs" && request.status() === 503,
    )
    await page.getByRole("button", { name: "Refresh" }).click()
    await failedRequest
    await expect(page.getByRole("alert")).toBeVisible()
    await expect(empty).toBeHidden()
})
