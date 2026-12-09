import { expect, readAdminSession, test } from "../utils/browser-fixtures"

test("scrolls long database query history within its panel", async ({ authenticatedPage: page }) => {
    const adminSession = await readAdminSession()
    await page.addInitScript(({ userId }) => {
        const key = `cache:${userId}`
        const cache = JSON.parse(sessionStorage.getItem(key) ?? "{}")
        cache["query.history"] = Array.from({ length: 20 }, (_, index) => `SELECT ${"column".repeat(40)} AS value_${index}`)
        sessionStorage.setItem(key, JSON.stringify(cache))
    }, { userId: adminSession.user.id })
    await page.goto("/developer/query")

    const history = page.locator("ol.history")
    const entries = history.locator(":scope > li > article.query")
    await expect(entries).toHaveCount(20)
    const codeblock = history.locator(".codeblock").first()
    await expect(codeblock).toHaveCSS("overflow-x", "auto")
    await expect(codeblock).toHaveCSS("overflow-y", "hidden")
    const actionButton = history.locator("footer.tools button").first()
    const expectedHoverColors = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        probe.style.color = "var(--light-base)"
        probe.style.backgroundColor = "var(--secondary-3)"
        root.append(probe)
        const styles = getComputedStyle(probe)
        const colors = { color: styles.color, backgroundColor: styles.backgroundColor }
        probe.remove()
        return colors
    })
    await actionButton.hover()
    await expect(actionButton).toHaveCSS("color", expectedHoverColors.color)
    await expect(actionButton).toHaveCSS("background-color", expectedHoverColors.backgroundColor)

    const dimensions = await history.evaluate(element => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
    }))
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight)
    const entryHeight = await entries.first().evaluate(element => element.clientHeight)
    expect(entryHeight).toBeLessThan(dimensions.clientHeight)
    const horizontalDimensions = await codeblock.evaluate(element => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
    }))
    expect(horizontalDimensions.scrollWidth).toBeGreaterThan(horizontalDimensions.clientWidth)

    await codeblock.hover()
    await page.mouse.wheel(500, 0)
    await expect.poll(() => codeblock.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)

    await codeblock.hover()
    await page.mouse.wheel(0, 500)
    await expect.poll(() => history.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
})
