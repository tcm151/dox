import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("separates the product catalog from its editor", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto("/admin/products")

    await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Create Product" })).toHaveCount(0)

    const productLinks = page.getByRole("list", { name: "Products" }).getByRole("link")
    await expect(productLinks.first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await productLinks.first().click()
    await expect(page).toHaveURL(/\/admin\/products\/editor\?id=/)
    await expect(page.locator("form")).toBeVisible()
    await expect(page.getByRole("list", { name: "Products" })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.locator("article.content-width").getByRole("link", { name: "Back", exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/products$/)
    await page.locator("article.content-width").getByRole("link", { name: "New Product", exact: true }).click()
    await expect(page).toHaveURL("/admin/products/editor")
    await expect(page.getByRole("heading", { name: "Create Product" })).toBeVisible()
})

test("generates product terms from the selected type and converts decimal prices", async ({ authenticatedPage: page }) => {
    const testId = uniqueTestId(12)
    const price = page.getByLabel("Price")

    await page.goto("/admin/products/editor")
    await expect(price).toHaveValue("5.00")
    await expect(page.getByLabel("Type").locator("option")).toHaveText(["Tokens", "Membership"])
    await page.getByLabel("ID").fill(`test-${testId}-tokens`)
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Test token package")
    await price.fill("0.01")
    await page.getByLabel("Token amount").fill("2048")

    const tokenRequestPromise = page.waitForRequest(request => request.url().endsWith("/api/admin/products/create") && request.method() === "POST")
    await page.locator("form").evaluate(form => (form as HTMLFormElement).requestSubmit())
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
        await page.goto("/admin/products/editor")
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
        await page.locator("form").evaluate(form => (form as HTMLFormElement).requestSubmit())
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

test("stacks admin settings navigation on narrow screens", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 400, height: 900 })
    await page.goto("/admin/settings")

    const panel = page.locator(".settings-panel")
    const navigation = panel.locator("nav.tabs")
    const content = panel.locator(".settings-content")
    const feedsTab = navigation.locator(".settings-tab-feeds")
    await expect(feedsTab).toBeVisible()
    await feedsTab.click()
    await expect(content.getByText("Allows users to find and search for content.")).toBeVisible()

    const layout = () => panel.evaluate(element => {
        const nav = element.querySelector("nav.tabs")!
        const section = element.querySelector(".settings-content")!
        const page = element.closest(".settings-page")!
        const navBounds = nav.getBoundingClientRect()
        const sectionBounds = section.getBoundingClientRect()
        const pageBounds = page.getBoundingClientRect()
        return {
            pageWidth: pageBounds.width,
            viewportWidth: innerWidth,
            direction: getComputedStyle(element).flexDirection,
            navFits: nav.scrollWidth <= nav.clientWidth,
            navLeft: navBounds.left,
            navBottom: navBounds.bottom,
            contentLeft: sectionBounds.left,
            contentTop: sectionBounds.top,
            contentWidth: sectionBounds.width,
            documentFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        }
    })

    for (const width of [390, 400]) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(async () => (await layout()).direction).toBe("column")
        const mobileLayout = await layout()
        expect(mobileLayout.pageWidth).toBeGreaterThan(mobileLayout.viewportWidth - 1)
        expect(mobileLayout.pageWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth)
        expect(mobileLayout.navFits).toBe(true)
        expect(mobileLayout.contentTop).toBeGreaterThan(mobileLayout.navBottom)
        expect(mobileLayout.contentWidth).toBeGreaterThan(250)
        expect(mobileLayout.documentFits).toBe(true)
    }

    for (const width of [768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(async () => (await layout()).direction).toBe("row")
        const desktopLayout = await layout()
        expect(desktopLayout.pageWidth).toBeGreaterThan(desktopLayout.viewportWidth - 1)
        expect(desktopLayout.pageWidth).toBeLessThanOrEqual(desktopLayout.viewportWidth)
        expect(desktopLayout.contentLeft).toBeGreaterThan(desktopLayout.navLeft)
        expect(desktopLayout.navFits).toBe(true)
        expect(desktopLayout.documentFits).toBe(true)
    }

    await page.goto("/admin/users")
    const boundedPage = page.locator("article.content-width")
    await expect(boundedPage).toBeVisible()
    const boundedLayout = await boundedPage.evaluate(element => {
        const bounds = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return {
            left: bounds.left,
            width: bounds.width,
            maxWidth: parseFloat(style.maxWidth),
            horizontalPadding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
            viewportWidth: innerWidth,
        }
    })
    expect(boundedLayout.width).toBeLessThanOrEqual(boundedLayout.maxWidth + boundedLayout.horizontalPadding)
    expect(boundedLayout.left).toBeCloseTo((boundedLayout.viewportWidth - boundedLayout.width) / 2, 0)
})
