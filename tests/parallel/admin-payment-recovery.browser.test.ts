import type { PaymentOperationResolution, PaymentRecovery } from "../../shared/types/requests"
import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"

test("resolves provider refunds and leaves unresolved cancellations in review", async ({ authenticatedPage: page }) => {
    let operations: PaymentRecovery[] = [
        {
            id: "paymentAdjustment:refund_review",
            kind: "voluntary_refund",
            targetType: "subscriptionInvoice",
            owner: { name: "Recovery Owner", tokens: 0 },
            amount: 500,
            currency: "cad",
            tokenAmount: 1_024,
            tokensReserved: true,
            providerPaymentId: "cs_test_refund_target",
            reason: "provider_conflict",
        },
        {
            id: "paymentAdjustment:cancel_review",
            kind: "membership_cancellation",
            targetType: "subscription",
            owner: { name: "Recovery Owner" },
            cancelAtPeriodEnd: false,
            providerSubscriptionId: "sub_test_cancel_target",
            linkedRefundStatus: "pending",
        },
    ]
    const actions: Array<{ path: string, body: { outcome: PaymentOperationResolution, providerResourceId?: string } }> = []

    await page.route(url => url.pathname.startsWith("/api/admin/payments/operations"), async (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (request.method() === "GET") {
            await route.fulfill({ json: operations })
            return
        }

        const body = request.postDataJSON() as { outcome: PaymentOperationResolution, providerResourceId?: string }
        actions.push({ path, body })
        if (body.outcome !== "no_action") {
            const operationId = path.split("/").at(-2)
            operations = operations.filter(operation => !operation.id.endsWith(`:${operationId}`))
        }
        await route.fulfill({ status: 204 })
    })
    await page.route(url => url.pathname === "/api/admin/payments/adjustments", async route => {
        await route.fulfill({ json: [] })
    })

    await page.goto("/store/recovery")
    await expect(page.getByRole("heading", { name: "Payment Review" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Adjustments", exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: "Audit", exact: true })).toBeVisible()

    const recoveryList = page.getByRole("list", { name: "Unresolved local payment operations" })
    const refund = recoveryList.locator("article.box").filter({ hasText: "Payment: cs_test_refund_target" })
    const cancellation = recoveryList.locator("article.box").filter({ hasText: "Subscription: sub_test_cancel_target" })
    await expect(refund.getByText("Wallet: 0 tokens")).toBeVisible()
    await expect(refund.getByText("Tokens: 1,024")).toBeVisible()
    await expect(refund.getByText("Conflicting provider evidence")).toBeVisible()
    await expect(cancellation.getByText("Invoice refund: pending")).toBeVisible()
    await expect(cancellation.getByRole("button", { name: "Confirm Provider Cancellation" })).toBeDisabled()

    const confirmRefund = refund.getByRole("button", { name: "Confirm Refund Succeeded" })
    await expect(confirmRefund).toBeDisabled()

    await refund.getByRole("button", { name: "Confirm Refund Failed" }).click()
    const failureConfirmation = page.getByRole("dialog", { name: "Record That the Refund Failed?" })
    await expect(failureConfirmation).toContainText("1,024 reserved tokens can be returned")
    expect(actions).toEqual([])
    await failureConfirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(failureConfirmation).toBeHidden()
    expect(actions).toEqual([])

    await refund.getByRole("button", { name: "Confirm Refund Canceled" }).click()
    const canceledConfirmation = page.getByRole("dialog", { name: "Record That the Refund Was Canceled?" })
    await expect(canceledConfirmation).toContainText("its timing will change to the end of the paid period")
    expect(actions).toEqual([])
    await page.keyboard.press("Escape")
    await expect(canceledConfirmation).toBeHidden()
    expect(actions).toEqual([])

    const resourceId = page.getByLabel("Verified provider Refund ID")
    await resourceId.fill("re_test_verified_refund")
    await expect(confirmRefund).toBeEnabled()
    await confirmRefund.click()
    const successConfirmation = page.getByRole("dialog", { name: "Record That the Refund Succeeded?" })
    await expect(successConfirmation).toContainText("wallet will not be debited again")
    await expect(successConfirmation).toContainText("may also request immediate membership cancellation")
    expect(actions).toEqual([])
    await successConfirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(successConfirmation).toBeHidden()
    await expect(refund).toHaveCount(0)
    await expect(cancellation).toBeVisible()

    await cancellation.getByRole("button", { name: "No Action; Keep in Review" }).click()
    await expect(page.getByText("The operation remains in review; no wallet or membership state was changed.")).toBeVisible()
    await expect(cancellation).toBeVisible()
    expect(actions).toEqual([
        {
            path: "/api/admin/payments/operations/refund_review/resolve",
            body: { outcome: "provider_succeeded", providerResourceId: "re_test_verified_refund" },
        },
        {
            path: "/api/admin/payments/operations/cancel_review/resolve",
            body: { outcome: "no_action" },
        },
    ])
})

test("confirms a cancellation once its linked invoice refund is complete", async ({ authenticatedPage: page }) => {
    let operations: PaymentRecovery[] = [{
        id: "paymentAdjustment:cancel_ready",
        kind: "membership_cancellation",
        targetType: "subscription",
        owner: { name: "Cancellation Owner" },
        cancelAtPeriodEnd: false,
        providerSubscriptionId: "sub_test_cancel_ready",
        linkedRefundStatus: "completed",
    }]
    const actions: Array<{ path: string, body: { outcome: PaymentOperationResolution, providerResourceId?: string } }> = []

    await page.route(url => url.pathname.startsWith("/api/admin/payments/operations"), async (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (request.method() === "GET") {
            await route.fulfill({ json: operations })
            return
        }

        actions.push({
            path,
            body: request.postDataJSON() as { outcome: PaymentOperationResolution, providerResourceId?: string },
        })
        operations = []
        await route.fulfill({ status: 204 })
    })
    await page.route(url => url.pathname === "/api/admin/payments/adjustments", async route => {
        await route.fulfill({ json: [] })
    })

    await page.goto("/store/recovery")
    const cancellation = page.getByRole("list", { name: "Unresolved local payment operations" })
        .locator("article.box")
        .filter({ hasText: "Subscription: sub_test_cancel_ready" })
    await expect(cancellation.getByText("Invoice refund: completed")).toBeVisible()

    const confirmCancellation = cancellation.getByRole("button", { name: "Confirm Provider Cancellation" })
    const confirmation = page.getByRole("dialog", { name: "Record Membership Cancellation?" })
    await confirmCancellation.click()
    await expect(confirmation).toContainText("effective immediately")
    expect(actions).toEqual([])
    await confirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(cancellation).toBeVisible()
    expect(actions).toEqual([])

    await confirmCancellation.click()
    await expect(confirmation).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(confirmation).toBeHidden()
    await expect(cancellation).toBeVisible()
    expect(actions).toEqual([])

    await confirmCancellation.click()
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(page.getByText("No unresolved local payment operations require recovery.")).toBeVisible()
    expect(actions).toEqual([{
        path: "/api/admin/payments/operations/cancel_ready/resolve",
        body: { outcome: "provider_succeeded" },
    }])
})

test("restricts the Store Audit tab to admins", async ({ authenticatedPage: page, authenticatedSession }) => {
    await seedBrowserSession(page, {
        ...authenticatedSession,
        user: {
            ...authenticatedSession.user,
            roles: authenticatedSession.user.roles.filter(role => role !== "admin"),
        },
    })

    await page.goto("/store/purchases")
    await expect(page.getByRole("link", { name: "Audit", exact: true })).toHaveCount(0)

    await page.goto("/store/recovery")
    await expect(page).toHaveURL(/\/store\/purchases$/)
})
