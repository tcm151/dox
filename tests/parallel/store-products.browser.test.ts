import { expect, mockTokenStoreSettings, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("separates the product catalog from its editor", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto("/store/products")

    await expect(page.getByRole("link", { name: "Products", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Create Product" })).toHaveCount(0)

    const productLinks = page.getByRole("list", { name: "Products" }).getByRole("link")
    await expect(productLinks.first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await productLinks.first().click()
    await expect(page).toHaveURL(/\/store\/products\/editor\?id=/)
    await expect(page.locator("form")).toBeVisible()
    await expect(page.getByRole("list", { name: "Products" })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    await page.setViewportSize({ width: 1280, height: 900 })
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

test("generates product terms from the selected type and converts decimal prices", async ({ authenticatedPage: page }) => {
    const testId = uniqueTestId(12)
    const price = page.getByLabel("Price")

    await page.goto("/store/products/editor")
    await expect(price).toHaveValue("5.00")
    const saveDraft = page.locator("article.product-editor > header").getByRole("button", { name: "Save Draft" })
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
        const billingInterval = page.getByLabel("Billing interval")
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
        const saveMembershipDraft = page.locator("article.product-editor > header").getByRole("button", { name: "Save Draft" })
        await expect(saveMembershipDraft).toBeVisible()
        await saveMembershipDraft.click()
        const membershipRequest = await membershipRequestPromise
        expect(membershipRequest.postDataJSON()).toMatchObject({
            type: "membership",
            key,
            name,
            price: 1230,
            billing: { mode: "subscription", interval },
            fulfillment: { tier: "member" },
        })
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
        await expect(billingInterval).toHaveValue(interval)
    }
})
