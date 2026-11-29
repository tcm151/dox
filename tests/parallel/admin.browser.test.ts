import { expect, test } from "../utils/browser-fixtures"

test("stacks admin settings navigation on narrow screens", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 400, height: 900 })
    await page.goto("/admin/settings")

    const panel = page.locator("section.settings-panel")
    const navigation = panel.locator("nav.tabs")
    const content = panel.locator("section.settings-content")
    await expect(navigation.getByRole("heading", { name: "feeds", exact: true })).toBeVisible()
    await navigation.getByRole("heading", { name: "feeds", exact: true }).click()
    await expect(content.getByText("Allows users to find and search for content.")).toBeVisible()

    const layout = () => panel.evaluate(element => {
        const nav = element.querySelector("nav.tabs")!
        const section = element.querySelector("section.settings-content")!
        const page = element.closest("article.settings-page")!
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
