import { expect, readAdminSession, test } from "../utils/browser-fixtures"

test("scrolls long database query results within the codeblock", async ({ authenticatedPage: page }) => {
    const adminSession = await readAdminSession()
    await page.addInitScript(({ userId }) => {
        const key = `cache:${userId}`
        const cache = JSON.parse(sessionStorage.getItem(key) ?? "{}")
        cache["query.tab"] = "Results"
        cache["query.results"] = [{
            rows: Array.from({ length: 80 }, (_, index) => ({
                index,
                value: `query result ${index}`,
            })),
        }]
        sessionStorage.setItem(key, JSON.stringify(cache))
    }, { userId: adminSession.user.id })
    await page.goto("/developer/query")

    const codeblock = page.locator(".results .codeblock")
    await expect(codeblock).toBeVisible()
    await expect(codeblock).toHaveCSS("overflow-y", "auto")
    const dimensions = await codeblock.evaluate(element => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
    }))
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight)

    await codeblock.hover()
    await page.mouse.wheel(0, 500)
    await expect.poll(() => codeblock.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
})
