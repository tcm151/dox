import type { Product } from "../../shared/types/payments"
import { expect, mockTokenStoreSettings, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("separates the product catalog from its editor", async ({ authenticatedPage: page }) => {
    await page.goto("/store/products")

    await expect(page.getByRole("link", { name: "Products", exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: "Tiers", exact: true })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Create Product" })).toHaveCount(0)
    await page.getByRole("link", { name: "Manage Tiers", exact: true }).click()
    await expect(page).toHaveURL("/store/tiers")
    await expect(page.getByRole("list", { name: "Subscription tiers" })).toBeVisible()
    await page.goto("/store/products")

    const productLinks = page.getByRole("list", { name: "Products" }).getByRole("link")
    await expect(productLinks.first()).toBeVisible()
    await productLinks.first().click()
    await expect(page).toHaveURL(/\/store\/products\/editor\?id=/)
    await expect(page.locator("form")).toBeVisible()
    await expect(page.getByRole("list", { name: "Products" })).toHaveCount(0)

    await page.locator("article.content-width").getByRole("link", { name: "Back", exact: true }).click()
    await expect(page).toHaveURL(/\/store\/products$/)
    await page.locator("article.content-width").getByRole("link", { name: "New Product", exact: true }).click()
    await expect(page).toHaveURL("/store/products/editor")
    await expect(page.getByRole("heading", { name: "Create Product" })).toBeVisible()
})

test("does not redirect removed Admin Product URLs to Store Products", async ({ authenticatedPage: page }) => {
    for (const path of ["/admin/products", "/admin/products/editor"]) {
        await page.goto(path)
        await expect(page).not.toHaveURL(/\/store\/products/)
    }
})

test("redirects non-admin users away from Store Product management", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    await mockTokenStoreSettings(page, apiUrl, authenticatedSession.accessToken, false)
    await seedBrowserSession(page, {
        ...authenticatedSession,
        user: {
            ...authenticatedSession.user,
            roles: authenticatedSession.user.roles.filter(role => role !== "admin"),
        },
    })

    await page.goto("/store/offers")
    await expect(page.getByRole("link", { name: "Products", exact: true })).toHaveCount(0)

    for (const path of ["/store/products", "/store/products/editor"]) {
        await page.goto(path)
        await expect(page).toHaveURL(/\/store\/offers$/)
        await expect(page.getByRole("heading", { name: "Products", exact: true })).toHaveCount(0)
    }
})

test("confirms publishing and archiving the selected product version", async ({ authenticatedPage: page }) => {
    let product: Product = {
        id: "product:catalog_confirmation",
        type: "tokens",
        status: "draft",
        key: "catalog-confirmation",
        version: 2,
        name: "Token package",
        price: 500,
        billing: { mode: "payment" },
        fulfillment: { tokens: 1024 },
        createdAt: "2026-12-17T12:00:00.000Z",
    }
    const publishPath = "/api/admin/products/catalog_confirmation/publish"
    const archivePath = "/api/admin/products/catalog_confirmation/archive"
    const actions: { path: string, method: string }[] = []

    await page.route(url => url.pathname === "/api/admin/products", route => route.fulfill({ json: [product] }))
    await page.route(url => url.pathname === publishPath || url.pathname === archivePath, async route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        actions.push({ path, method: request.method() })
        product = { ...product, status: path === publishPath ? "active" : "archived" }
        await route.fulfill({ json: product })
    })

    await page.goto(`/store/products/editor?id=${encodeURIComponent(product.id)}`)
    const archive = page.getByRole("button", { name: "Archive", exact: true })
    const archiveConfirmation = page.getByRole("dialog", { name: "Archive Product Version?" })
    await archive.click()
    await expect(archiveConfirmation).toContainText("no longer be edited or published")
    await archiveConfirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(archiveConfirmation).toBeHidden()
    expect(actions).toEqual([])

    const publish = page.getByRole("button", { name: "Publish", exact: true })
    const publishConfirmation = page.getByRole("dialog", { name: "Publish Product Version?" })
    await publish.click()
    await expect(publishConfirmation).toContainText("Token package (v2)")
    await expect(publishConfirmation).toContainText("archives any previous active version")
    expect(actions).toEqual([])
    await page.keyboard.press("Escape")
    await expect(publishConfirmation).toBeHidden()
    expect(actions).toEqual([])

    await publish.click()
    await publishConfirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(publishConfirmation).toBeHidden()
    await expect(page.getByRole("button", { name: "New Version", exact: true })).toBeVisible()
    expect(actions).toEqual([{ path: publishPath, method: "POST" }])

    await archive.click()
    await expect(archiveConfirmation).toContainText("removes the offer from new purchases")
    await expect(archiveConfirmation).toContainText("Existing Checkouts keep their original terms")
    expect(actions).toEqual([{ path: publishPath, method: "POST" }])
    await archiveConfirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(archiveConfirmation).toBeHidden()
    await expect(page.getByText(/v2.*archived/)).toBeVisible()
    await expect(archive).toHaveCount(0)
    expect(actions).toEqual([
        { path: publishPath, method: "POST" },
        { path: archivePath, method: "POST" },
    ])
})

test("generates product terms from the selected type and converts decimal prices", async ({ authenticatedPage: page }) => {
    const testId = uniqueTestId(12)
    const price = page.getByLabel("Price")

    await page.goto("/store/products/editor")
    await expect(price).toHaveValue("5.00")
    const saveDraft = page.locator("article.product-editor > header").getByRole("button", { name: "Save" })
    await expect(saveDraft).toBeVisible()
    await expect(page.getByLabel("Type").locator("option")).toHaveText(["Tokens", "Membership"])
    await page.getByLabel("ID").fill(`test-${testId}-tokens`)
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Test token package")
    await price.fill("0.01")
    await page.getByLabel("Token amount").fill("2048")

    const tokenRequestPromise = page.waitForRequest(request => request.url().endsWith("/api/admin/products/create") && request.method() === "POST")
    await saveDraft.click()
    const tokenRequest = await tokenRequestPromise
    expect(tokenRequest.postDataJSON()).toMatchObject({
        type: "tokens",
        key: `test-${testId}-tokens`,
        name: "Test token package",
        price: 1,
        billing: { mode: "payment" },
        fulfillment: { tokens: 2048 },
    })
    await expect(page.getByRole("heading", { name: "Test token package" })).toBeVisible()
    await expect(price).toHaveValue("0.01")

    for (const interval of ["week", "month", "year"] as const) {
        await page.goto("/store/products/editor")
        await page.getByLabel("Type").selectOption("membership")
        const tier = page.getByLabel("Tier")
        await expect(tier.locator("option")).toContainText(["Basic"])
        await tier.selectOption("subscriptionTier:basic")
        const billingInterval = page.getByLabel("Billing Interval")
        await expect(billingInterval.locator("option")).toHaveText(["Weekly", "Monthly", "Yearly"])
        await expect(billingInterval).toHaveValue("month")
        await billingInterval.selectOption(interval)

        const key = `test-${testId}-membership-${interval}`
        const name = `Test ${interval} membership`
        await page.getByLabel("ID").fill(key)
        await page.getByRole("textbox", { name: "Name", exact: true }).fill(name)
        await price.fill("12.3")
        await price.blur()
        await expect(price).toHaveValue("12.30")

        const membershipRequestPromise = page.waitForRequest(request => request.url().endsWith("/api/admin/products/create") && request.method() === "POST")
        const saveMembershipDraft = page.locator("article.product-editor > header").getByRole("button", { name: "Save" })
        await expect(saveMembershipDraft).toBeVisible()
        await saveMembershipDraft.click()
        const membershipRequest = await membershipRequestPromise
        expect(membershipRequest.postDataJSON()).toMatchObject({
            type: "membership",
            key,
            name,
            price: 1230,
            billing: { mode: "subscription", interval },
            fulfillment: { tier: "subscriptionTier:basic" },
        })
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
        await expect(billingInterval).toHaveValue(interval)
    }
})

test("creates a shared tier and selects it for a membership product", async ({ authenticatedPage: page, authenticatedSession, databaseQuery }) => {
    const testId = uniqueTestId(12)
    const tierName = `Product editor tier ${testId}`
    const key = `membership-${testId}`
    let tierId: string | undefined

    try {
        await page.goto("/store/tiers")
        await expect(page.getByRole("list", { name: "Subscription tiers" }).getByText("Basic")).toBeVisible()
        const tierNameInput = page.getByRole("textbox", { name: "Name", exact: true })
        await tierNameInput.fill(tierName)
        await expect(tierNameInput).toHaveValue(tierName)
        const tierResponsePromise = page.waitForResponse(response => response.url().endsWith("/api/admin/subscription/tier/create") && response.request().method() === "POST")
        const saveTier = page.getByRole("button", { name: "Save", exact: true })
        await expect(saveTier).toHaveAttribute("type", "submit")
        await expect(saveTier).toBeEnabled()
        await saveTier.click()
        const tierResponse = await tierResponsePromise
        const tierResult = await tierResponse.json() as { id: string, level: number }
        tierId = tierResult.id
        await expect(page.getByRole("list", { name: "Subscription tiers" }).getByText(tierName)).toBeVisible()

        await page.goto("/store/products/editor")
        await page.getByLabel("Type").selectOption("membership")
        const tier = page.getByLabel("Tier")
        await expect(tier.locator("option").filter({ hasText: tierName })).toHaveText(`${tierName}`)
        await tier.selectOption(tierId)
        await page.getByLabel("ID").fill(key)
        await page.getByRole("textbox", { name: "Name", exact: true }).fill("Shared tier membership product")
        await page.getByLabel("Price").fill("0")
        await page.getByLabel("Billing Interval").selectOption("year")

        const requestPromise = page.waitForRequest(request => request.url().endsWith("/api/admin/products/create") && request.method() === "POST")
        await page.locator("article.product-editor > header").getByRole("button", { name: "Save" }).click()
        const request = await requestPromise
        expect(request.postDataJSON()).toMatchObject({
            type: "membership",
            key,
            price: 0,
            billing: { mode: "subscription", interval: "year" },
            fulfillment: { tier: tierId },
        })
    }
    finally {
        await databaseQuery(authenticatedSession.accessToken, `
            DELETE product WHERE key = "${key}";
            ${tierId ? `DELETE ${tierId};` : ""}
        `)
    }
})
