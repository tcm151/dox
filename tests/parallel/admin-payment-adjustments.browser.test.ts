import type { ProviderAdjustmentReview } from "../../shared/types/requests"
import { expect, test } from "../utils/browser-fixtures"

test("reviews provider payment adjustments and disables unaffordable debits", async ({ authenticatedPage: page }) => {
    let reviews: ProviderAdjustmentReview[] = [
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
    await page.route(url => new URL(url).pathname === "/api/admin/payments/operations", async route => {
        await route.fulfill({ json: [] })
    })

    await page.goto("/store/recovery")
    await expect(page.getByRole("heading", { name: "Payment Review" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Adjustments" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Recovery" })).toBeVisible()
    await expect(page.getByText("Review Owner").first()).toBeVisible()
    await expect(page.getByText("Provider target: checkout:reviewable")).toHaveCount(0)
    await expect(page.getByText("Provider event IDs")).toHaveCount(0)
    await expect(page.getByText("Pending: 2,048 tokens")).toHaveCount(0)
    await expect(page.getByText("Credited: 1,024 tokens")).toHaveCount(2)
    await expect(page.getByText("Wallet: 2,048 tokens")).toBeVisible()

    const debitButtons = page.getByRole("button", { name: "Debit Full Credited Amount", exact: true })
    const resolveButtons = page.getByRole("button", { name: "Resolve Without Debit", exact: true })
    await expect(debitButtons).toHaveCount(2)
    await expect(debitButtons.nth(0)).toBeEnabled()
    await expect(debitButtons.nth(1)).toBeDisabled()
    await expect(resolveButtons.first()).toBeEnabled()

    await debitButtons.nth(0).click()
    const debitConfirmation = page.getByRole("dialog", { name: "Debit Credited Tokens?" })
    await expect(debitConfirmation).toContainText("Debit 1,024 tokens")
    await expect(debitConfirmation).toContainText("pending token credits for this Checkout will be canceled")
    expect(actions).toEqual([])
    await debitConfirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(debitConfirmation).toBeHidden()
    expect(actions).toEqual([])

    await debitButtons.nth(0).click()
    await debitConfirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(debitConfirmation).toBeHidden()
    await expect(resolveButtons).toHaveCount(1)
    expect(actions).toEqual(["/api/admin/payments/adjustments/checkout_reviewable/debit"])

    await resolveButtons.click()
    const resolveConfirmation = page.getByRole("dialog", { name: "Resolve Without Debit?" })
    await expect(resolveConfirmation).toContainText("wallet balance will not change")
    expect(actions).toEqual(["/api/admin/payments/adjustments/checkout_reviewable/debit"])
    await page.keyboard.press("Escape")
    await expect(resolveConfirmation).toBeHidden()
    await expect(resolveButtons).toBeVisible()
    expect(actions).toHaveLength(1)

    await resolveButtons.click()
    await resolveConfirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(resolveConfirmation).toBeHidden()
    await expect(page.getByText("No provider payment adjustments are awaiting review.")).toBeVisible()
    expect(actions).toEqual([
        "/api/admin/payments/adjustments/checkout_reviewable/debit",
        "/api/admin/payments/adjustments/invoice_unaffordable/resolve",
    ])
})
