import { expect, readAdminSession, test } from "../utils/browser-fixtures"

test("scrolls long database query history within its panel", async ({ authenticatedPage: page }) => {
    const adminSession = await readAdminSession()
    await page.addInitScript(({ userId }) => {
        const key = `storage:${userId}`
        const cache = JSON.parse(localStorage.getItem(key) ?? "{}")
        cache["query.history"] = Array.from({ length: 20 }, (_, index) => `SELECT ${"column".repeat(40)} AS value_${index}`)
        localStorage.setItem(key, JSON.stringify(cache))
    }, { userId: adminSession.user.id })
    await page.goto("/developer/query")

    const history = page.locator("ol.history")
    const entries = history.locator(":scope > li > article.query")
    await expect(entries).toHaveCount(20)
    const codeblock = history.locator(".codeblock").first()
    const scrollableCode = codeblock.locator("pre code")
    await expect(codeblock).toHaveCSS("overflow-x", "auto")
    await expect(codeblock).toHaveCSS("overflow-y", "hidden")
    await expect(scrollableCode).toHaveCSS("overflow-x", "auto")
    const actionButton = history.locator("footer.tools button").first()
    const expectedHoverColors = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        probe.style.color = "var(--secondary-contrast)"
        probe.style.backgroundColor = "var(--secondary)"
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
    const horizontalDimensions = await scrollableCode.evaluate(element => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
    }))
    expect(horizontalDimensions.scrollWidth).toBeGreaterThan(horizontalDimensions.clientWidth)

    await scrollableCode.hover()
    await page.mouse.wheel(500, 0)
    await expect.poll(() => scrollableCode.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)

    await codeblock.hover()
    await page.mouse.wheel(0, 500)
    await expect.poll(() => history.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
})

test("persists query history in local storage", async ({ authenticatedPage: page, authenticatedSession }) => {
    const query = "RETURN 1;"
    await page.goto("/developer/query")
    await page.getByRole("textbox").fill(query)
    await page.getByRole("button", { name: "Submit" }).click()
    await expect(page.getByRole("navigation", { name: "Query results" })).toBeVisible()
    await expect.poll(() => page.evaluate(userId => {
        const values = JSON.parse(localStorage.getItem(`storage:${userId}`) ?? "{}")
        return values["query.history"]?.[0]
    }, authenticatedSession.user.id)).toBe(query)

    await page.reload()
    await page.getByRole("button", { name: "History" }).click()
    const history = page.locator("ol.history")
    await expect(history.locator(":scope > li > article.query")).toHaveCount(1)
    await expect(history).toContainText(query)
})
