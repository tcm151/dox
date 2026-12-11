import { expect, test } from "../utils/browser-fixtures"

const invoicePaidAt = new Date(Date.now() - 60_000).toISOString()
const invoicePeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString()
const membershipHistory = [{
    id: "subscription:browser-membership-cancel",
    status: "active",
    expiresAt: invoicePeriodEnd,
    cancelAtExpiry: false,
    currency: "cad",
    latestInvoiceId: "subscriptionInvoice:browser-membership-cancel",
    adjustments: [],
    offer: {
        name: "Basic",
        price: 500,
        interval: "month",
    },
    invoices: [{
        id: "subscriptionInvoice:browser-membership-cancel",
        status: "paid",
        amount: 500,
        currency: "cad",
        periodEnd: invoicePeriodEnd,
        paidAt: invoicePaidAt,
        adjustments: [],
    }],
}]

test("schedules membership cancellation at period end from purchase history", async ({ authenticatedPage: page }) => {
    let cancellationRequested = false
    const actions: string[] = []

    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/products", async route => {
        await route.fulfill({ json: { currency: "cad", offers: [] } })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({
            json: membershipHistory.map(membership => ({
                ...membership,
                cancelAtExpiry: cancellationRequested,
                adjustments: cancellationRequested ? [{
                    id: "paymentAdjustment:browserCancellation",
                    kind: "membership_cancellation",
                    target: membership.id,
                    status: "completed",
                    cancelAtPeriodEnd: true,
                    events: [],
                    createdAt: invoicePaidAt,
                }] : membership.adjustments,
            })),
        })
    })
    await page.route(url => url.pathname === "/api/profile/membership/cancel", async route => {
        actions.push(new URL(route.request().url()).pathname)
        cancellationRequested = true
        await route.fulfill({
            json: {
                id: "paymentAdjustment:browserCancellation",
                kind: "membership_cancellation",
                status: "completed",
                target: "subscription:browser-membership-cancel",
                targetType: "subscription",
                owner: { id: "user:developer", name: "Developer", tokens: 1_024 },
                amount: 500,
                currency: "cad",
                reservedTokens: 0,
                cancelAtPeriodEnd: true,
            },
        })
    })

    await page.goto("/store/purchases")
    await expect(page.getByRole("button", { name: "Refund invoice and cancel membership subscriptionInvoice:browser-membership-cancel" })).toBeVisible()
    await page.getByRole("button", { name: "Cancel at period end subscription:browser-membership-cancel" }).click()
    await expect(page.getByText("Membership cancellation is scheduled for the end of the paid period.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Cancel at period end subscription:browser-membership-cancel" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Refund invoice and cancel membership subscriptionInvoice:browser-membership-cancel" })).toHaveCount(0)
    expect(actions).toEqual(["/api/profile/membership/cancel"])
})
