import type { PaymentAdjustmentReview } from "../../shared/types/payments"
import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"

test("reviews provider payment adjustments and disables unaffordable debits", async ({ authenticatedPage: page }) => {
    let reviews: PaymentAdjustmentReview[] = [
        {
            id: "paymentAdjustment:checkout_reviewable",
            targetType: "checkout",
            owner: { name: "Review Owner", tokens: 2048 },
            kind: "refund",
            amount: 1500,
            currency: "cad",
            creditedTokens: 1024,
            reason: "partial_refund",
        },
        {
            id: "paymentAdjustment:invoice_unaffordable",
            targetType: "subscriptionInvoice",
            owner: { name: "Review Owner", tokens: 512 },
            kind: "dispute",
            amount: 500,
            currency: "cad",
            creditedTokens: 1024,
            reason: "dispute",
        },
    ]
    const actions: string[] = []

    await page.route(url => new URL(url).pathname.startsWith("/api/admin/payments/adjustments"), async (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (request.method() === "GET") {
            await route.fulfill({ status: 200, json: reviews })
            return
        }

        actions.push(path)
        const adjustmentId = path.split("/").at(-2)
        reviews = reviews.filter(review => !review.id.endsWith(`:${adjustmentId}`))
        await route.fulfill({ status: 204 })
    })

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/store/adjustments")
    await expect(page.getByRole("heading", { name: "Adjustments" })).toBeVisible()
    await expect(page.getByText("Review Owner").first()).toBeVisible()
    await expect(page.getByText("Provider target: checkout:reviewable")).toHaveCount(0)
    await expect(page.getByText("Provider event IDs")).toHaveCount(0)
    await expect(page.getByText("Pending: 2,048 tokens")).toHaveCount(0)
    await expect(page.getByText("Credited: 1,024 tokens")).toHaveCount(2)
    await expect(page.getByText("Wallet: 2,048 tokens")).toBeVisible()

    const debitButtons = page.getByRole("button", { name: "Debit full credited amount" })
    await expect(debitButtons).toHaveCount(2)
    await expect(debitButtons.nth(0)).toBeEnabled()
    await expect(debitButtons.nth(1)).toBeDisabled()
    await expect(page.getByRole("button", { name: "Resolve without debit" }).first()).toBeEnabled()

    const mobileOverflows = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(mobileOverflows).toBe(false)

    await debitButtons.nth(0).click()
    await expect(page.getByRole("button", { name: "Resolve without debit" })).toHaveCount(1)
    expect(actions).toEqual(["/api/admin/payments/adjustments/checkout_reviewable/debit"])

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.getByRole("button", { name: "Resolve without debit" }).click()
    await expect(page.getByText("No provider payment adjustments are awaiting review.")).toBeVisible()
    expect(actions).toEqual([
        "/api/admin/payments/adjustments/checkout_reviewable/debit",
        "/api/admin/payments/adjustments/invoice_unaffordable/resolve",
    ])
    const desktopOverflows = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(desktopOverflows).toBe(false)
})

test("restricts the Store Adjustments tab to admins", async ({ authenticatedPage: page, authenticatedSession }) => {
    await seedBrowserSession(page, {
        ...authenticatedSession,
        user: {
            ...authenticatedSession.user,
            roles: authenticatedSession.user.roles.filter(role => role !== "admin"),
        },
    })

    await page.goto("/store/purchases")
    await expect(page.getByRole("link", { name: "Adjustments", exact: true })).toHaveCount(0)

    await page.goto("/store/adjustments")
    await expect(page).toHaveURL(/\/store\/purchases$/)
    await expect(page.getByRole("link", { name: "Adjustments", exact: true })).toHaveCount(0)
})
