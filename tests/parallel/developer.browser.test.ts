import { expect, test, readAdminSession } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("shows safe developer diagnostics and a copyable support summary", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/developer/info")
    await expect(authenticatedPage.locator(".developer").getByRole("link", { name: "Payments", exact: true })).toHaveCount(0)

    const info = authenticatedPage.locator(".developer-info")
    const table = info.getByRole("table", { name: "Developer diagnostics" })
    await expect(table).toBeVisible()
    await expect(info.getByRole("table")).toHaveCount(1)
    await expect(table.getByRole("columnheader")).toHaveCount(2)
    for (const cell of await table.locator("th, td").all()) {
        await expect(cell).toHaveCSS("text-align", "left")
    }

    const row = (label: string) => table.getByRole("row").filter({ hasText: label })
    for (const label of ["Version", "Base URL", "Mode", "Build date", "Git commit", "Git ref"]) {
        const rowValue = row(label)
        await expect(rowValue).toBeVisible()
        await expect(rowValue.getByRole("rowheader", { name: label, exact: true })).toBeVisible()
        if (label === "Mode") {
            await expect(rowValue).toContainText(/Development|Production/)
        }
        else if (label === "Base URL") {
            await expect(rowValue.getByRole("cell")).toHaveText(new URL(authenticatedPage.url()).origin)
        }
        else if (label === "Version") {
            await expect(rowValue.getByRole("cell")).not.toBeEmpty()
        }
        else {
            await expect(rowValue.getByRole("cell")).not.toBeEmpty()
        }
    }

    await expect(row("Version").getByRole("rowheader")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await expect(info).not.toContainText(/SMTP|password|database URL/i)

    await authenticatedPage.context().grantPermissions(["clipboard-read", "clipboard-write"])
    await info.getByRole("button", { name: "Copy Summary" }).click()
    await expect.poll(() => authenticatedPage.evaluate(() => navigator.clipboard.readText()))
        .toContain("ClassicForum support summary")
})

test.describe("developer error filters", () => {
    test("lays out developer error filters like feed search", async ({ authenticatedPage: page }) => {
        await page.goto("/developer/errors")

        const filters = page.locator(".filters")
        const fields = filters.locator(":scope > .field")
        await expect(filters).toBeVisible()
        await expect(filters).toHaveCSS("flex-wrap", "wrap")
        await expect(fields).toHaveCount(5)
        for (const field of await fields.all()) {
            await expect(field).toHaveCSS("flex-direction", "column")
        }
    })

    test("applies developer error filters when changed and searches by request ID", async ({ authenticatedPage: page }) => {
        const queries: string[] = []
        await page.route(url => url.pathname === "/api/developer/error", async route => {
            queries.push(new URL(route.request().url()).search)
            await route.continue()
        })
        await page.goto("/developer/errors")

        await page.getByLabel("Results").selectOption("25")
        await expect.poll(() => queries.some(query => new URLSearchParams(query).get("limit") === "25")).toBe(true)

        const requestId = `search-${uniqueTestId()}`
        const requestIdInput = page.getByRole("searchbox", { name: "ID" })
        await requestIdInput.fill(requestId)
        await requestIdInput.press("Tab")
        await expect.poll(() => new URL(page.url()).searchParams.get("requestId")).toBe(requestId)
        await expect.poll(() => queries.some(query => new URLSearchParams(query).get("requestId") === requestId)).toBe(true)
    })
})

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
