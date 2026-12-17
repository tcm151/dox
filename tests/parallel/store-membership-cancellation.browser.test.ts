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
    const actions: { method: string, expectedMembershipId: string | null }[] = []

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
        const request = route.request()
        actions.push({
            method: request.method(),
            expectedMembershipId: new URL(request.url()).searchParams.get("expectedMembershipId"),
        })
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
    await expect(page.getByRole("button", { name: "Refund Invoice and Cancel Membership subscriptionInvoice:browser-membership-cancel" })).toBeVisible()
    const cancel = page.getByRole("button", { name: "Cancel at Period End subscription:browser-membership-cancel" })
    const confirmation = page.getByRole("dialog", { name: "Cancel Membership Renewal?" })
    await cancel.click()
    await expect(confirmation).toContainText("benefits through the end of the paid period")
    await expect(confirmation).toContainText("does not issue a refund or deduct tokens")
    expect(actions).toEqual([])
    await confirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(confirmation).toBeHidden()
    expect(actions).toEqual([])

    await cancel.click()
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(page.getByText("Membership cancellation is scheduled for the end of the paid period.")).toBeVisible()
    await expect(cancel).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Refund Invoice and Cancel Membership subscriptionInvoice:browser-membership-cancel" })).toHaveCount(0)
    expect(actions).toEqual([{ method: "POST", expectedMembershipId: "subscription:browser-membership-cancel" }])
})
