import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import type { MembershipHistoryItem } from "../../shared/types/requests"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"

const invoicePaidAt = new Date(Date.now() - 30_000).toISOString()
const olderInvoicePaidAt = new Date(Date.now() - 120_000).toISOString()
const membershipHistory: MembershipHistoryItem[] = [{
    id: "subscription:browser-membership",
    status: "active",
    expiresAt: "2030-02-01T00:00:00.000Z",
    cancelAtExpiry: false,
    currency: "cad",
    latestInvoiceId: "subscriptionInvoice:browserInvoice",
    adjustments: [],
    offer: {
        name: "Basic",
        price: 500,
        interval: "month",
    },
    invoices: [{
        id: "subscriptionInvoice:browserInvoice",
        status: "paid",
        amount: 500,
        currency: "cad",
        periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString(),
        paidAt: invoicePaidAt,
        adjustments: [],
    }, {
        id: "subscriptionInvoice:browserOlderInvoice",
        status: "paid",
        amount: 500,
        currency: "cad",
        periodEnd: invoicePaidAt,
        paidAt: olderInvoicePaidAt,
        adjustments: [],
    }],
}]

test("shows membership offer terms and starts its mocked checkout", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    test.setTimeout(30_000)
    const headers = { Authorization: authenticatedSession.accessToken }
    const response = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(response.ok()).toBe(true)
    const original = await response.json() as AppSettings
    const membershipSettings: AppSettings = {
        ...original,
        tokens: { ...original.tokens, enabled: false },
        payments: {
            ...original.payments,
            checkout: { enabled: true },
            store: { enabled: true },
            products: { enabled: false },
            subscriptions: { enabled: true },
        },
    }
    const settingsRoute = (url: URL) => url.pathname === "/api/settings/default"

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
                    name: "Basic",
                    price: 500,
                    billing: { mode: "subscription", interval: "month" },
                    fulfillment: { tier: "subscriptionTier:basic" },
                    createdAt: "2026-12-06T00:00:00.000Z",
                }],
            },
        })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/products", async route => {
        await route.fulfill({
            json: {
                currency: "cad",
                offers: [],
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
    await page.route(settingsRoute, route => route.fulfill({ json: membershipSettings }))
    await page.route("https://checkout.example.test/**", async route => {
        await route.fulfill({ contentType: "text/html", body: "Membership Checkout" })
    })

    try {
        await page.goto("/store/offers")

        await expect(page.getByRole("heading", { name: "Store", exact: true })).toBeVisible()
        await expect(page.getByRole("heading", { name: "Memberships", exact: true })).toBeVisible()
        await expect(page.getByText("Token use is disabled, so paid memberships will not include token stipends.", { exact: true })).toBeVisible()
        await expect(page.getByRole("link", { name: "Memberships", exact: true })).toHaveCount(0)
        const offers = page.getByRole("list", { name: "Membership offers" }).getByRole("listitem")
        await expect(offers).toHaveCount(1)
        await expect(offers.first()).toContainText("Basic")
        await expect(offers.first()).toContainText("$5.00/month")

        await offers.getByRole("button", { name: "Continue to Checkout" }).click()
        await expect(page).toHaveURL("https://checkout.example.test/membership")
        expect(checkoutRequests).toEqual([{ product: "product:browser-membership" }])
    }
    finally {
        await page.unroute(settingsRoute)
    }
})

test("shows verified membership and invoice details in purchase history", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({ json: membershipHistory })
    })

    await page.goto("/store/purchases")

    await expect(page.getByRole("region", { name: "Membership history" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Membership", exact: true })).toBeVisible()
    await expect(page.getByText("Basic", { exact: true })).toBeVisible()
    await expect(page.getByText("active", { exact: true })).toBeVisible()
    await expect(page.getByText("Membership active through")).toBeVisible()
    const membershipTags = page.getByRole("region", { name: "Membership history" }).locator("article.box > header").nth(1)
    await expect(membershipTags.locator(".tag").nth(4)).toHaveAttribute("title", invoicePaidAt.split(".")[0]?.replace("T", " "))
    const invoices = page.getByRole("list", { name: "Membership invoice history" })
    await expect(invoices.getByRole("listitem")).toHaveCount(2)
    await expect(invoices.getByText("paid", { exact: true })).toHaveCount(2)
    await expect(page.getByRole("button", { name: "Refund invoice and cancel membership subscriptionInvoice:browserInvoice" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Refund invoice and cancel membership subscriptionInvoice:browserOlderInvoice" })).toHaveCount(0)
})

test("keeps the cancellation message by the heading and shows refunded status before the membership name", async ({ authenticatedPage: page }) => {
    const membership = membershipHistory[0]
    if (!membership) throw new Error("Missing membership history fixture.")
    const refundedMembership: MembershipHistoryItem = {
        ...membership,
        status: "canceled",
        canceledAt: invoicePaidAt,
        latestInvoiceId: "subscriptionInvoice:browserRefundedInvoice",
        invoices: [{
            ...membership.invoices[0]!,
            id: "subscriptionInvoice:browserRefundedInvoice",
            adjustments: [{ kind: "voluntary_refund", status: "completed" }],
        }],
    }

    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({ json: [refundedMembership] })
    })

    await page.goto("/store/purchases")

    const membershipCard = page.getByRole("region", { name: "Membership history" }).locator("article.box").first()
    const membershipHeader = membershipCard.locator(":scope > header").first()
    await expect(membershipHeader.getByRole("heading", { name: "Membership", exact: true })).toBeVisible()
    await expect(membershipHeader).toContainText("Canceled")
    const membershipTags = membershipCard.locator(":scope > header").nth(1)
    await expect(membershipTags.locator(".tag").nth(0)).toHaveText("canceled")
    await expect(membershipTags.locator(".tag").nth(1)).toHaveText("Basic")
    await expect(membershipTags).not.toContainText("Dec 11, 2026")
    await expect(membershipCard.locator(":scope > p").filter({ hasText: "Canceled" })).toHaveCount(0)

    const invoices = membershipCard.getByRole("list", { name: "Membership invoice history" })
    await expect(invoices.getByText("refund completed", { exact: true })).toHaveCount(0)
    await expect(invoices.getByText("refunded", { exact: true })).toBeVisible()
    await expect(invoices.getByText("paid", { exact: true })).toHaveCount(0)
})

test("refunds an eligible invoice and cancels its membership from purchase history", async ({ authenticatedPage: page }) => {
    let refundStatus: "completed" | undefined
    let cancellationRequested = false
    const actions: { path: string, method: string, expectedInvoiceId: string | null }[] = []

    await page.route(url => url.pathname === "/api/store/purchases", async route => {
        await route.fulfill({ json: [] })
    })
    await page.route(url => url.pathname === "/api/store/subscriptions/history", async route => {
        await route.fulfill({
            json: membershipHistory.map(membership => ({
                ...membership,
                status: cancellationRequested ? "canceled" : membership.status,
                cancelAtExpiry: false,
                adjustments: cancellationRequested ? [{
                    id: "paymentAdjustment:browserCancellation",
                    kind: "membership_cancellation",
                    target: membership.id,
                    status: "completed",
                    cancelAtPeriodEnd: false,
                    events: [],
                    createdAt: invoicePaidAt,
                }] : membership.adjustments,
                invoices: membership.invoices.map(invoice => ({
                    ...invoice,
                    adjustments: refundStatus ? [{
                        id: "paymentAdjustment:browserRefund",
                        kind: "voluntary_refund",
                        target: invoice.id,
                        status: refundStatus,
                        events: [],
                        createdAt: invoicePaidAt,
                    }] : invoice.adjustments,
                })),
            })),
        })
    })
    await page.route(url => url.pathname === "/api/profile/membership/refund"
        || url.pathname === "/api/profile/membership/cancel", async route => {
        const request = route.request()
        const url = new URL(request.url())
        actions.push({
            path: url.pathname,
            method: request.method(),
            expectedInvoiceId: url.searchParams.get("expectedInvoiceId"),
        })
        if (url.pathname !== "/api/profile/membership/refund") {
            await route.fulfill({ status: 501 })
            return
        }
        refundStatus = "completed"
        cancellationRequested = true
        await route.fulfill({
            json: {
                id: "paymentAdjustment:browserInvoiceRefund",
                kind: "voluntary_refund",
                status: "completed",
                target: "subscriptionInvoice:browserInvoice",
                targetType: "subscriptionInvoice",
                owner: { id: "user:developer", name: "Developer", tokens: 0 },
                amount: 500,
                currency: "cad",
                reservedTokens: 1_024,
            },
        })
    })

    await page.goto("/store/purchases")
    const refund = page.getByRole("button", { name: "Refund invoice and cancel membership subscriptionInvoice:browserInvoice" })
    const confirmation = page.getByRole("dialog", { name: "Refund membership invoice?" })
    await refund.click()
    await expect(confirmation).toContainText("$5.00 CAD")
    await expect(confirmation).toContainText("membership ends immediately only if the refund succeeds")
    expect(actions).toEqual([])
    await page.keyboard.press("Escape")
    await expect(confirmation).toBeHidden()
    expect(actions).toEqual([])

    await refund.click()
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(page.getByText("Refund completed and membership canceled.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Cancel at period end subscription:browser-membership" })).toHaveCount(0)
    expect(actions).toEqual([{
        path: "/api/profile/membership/refund",
        method: "POST",
        expectedInvoiceId: "subscriptionInvoice:browserInvoice",
    }])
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
                provider = {},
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
