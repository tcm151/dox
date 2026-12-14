import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test.describe("developer error filters", () => {
    test("lays out developer error filters like feed search", async ({ authenticatedPage: page }) => {
        await page.goto("/developer/errors")

        const filters = page.locator(".filters")
        const fields = filters.locator(".field")
        await expect(filters).toBeVisible()
        await expect(filters).toHaveCSS("flex-wrap", "wrap")
        await expect(fields).toHaveCount(5)
        await expect(filters.locator(":scope > .row > .field")).toHaveCount(3)
        for (const field of await fields.all()) {
            await expect(field).toHaveCSS("flex-direction", "column")
        }
        for (const code of ["405", "409", "501", "502"]) {
            await expect(page.getByText(code, { exact: true })).toBeVisible()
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
        await requestIdInput.press("Enter")
        await expect.poll(() => new URL(page.url()).searchParams.get("requestId")).toBe(requestId)
        await expect.poll(() => queries.some(query => new URLSearchParams(query).get("requestId") === requestId)).toBe(true)
    })
})

