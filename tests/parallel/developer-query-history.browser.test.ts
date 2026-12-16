import { expect, test } from "../utils/browser-fixtures"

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
