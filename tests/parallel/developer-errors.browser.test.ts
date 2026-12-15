import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test.describe("developer error filters", () => {
    test("keeps advanced developer error filters collapsed by default", async ({ authenticatedPage: page }) => {
        await page.goto("/developer/errors")

        const filters = page.locator(".filters")
        const fields = filters.locator(".field")
        await expect(filters).toBeVisible()
        await expect(filters).toHaveCSS("flex-wrap", "wrap")
        await expect(fields).toHaveCount(2)
        await expect(page.getByLabel("Results").locator("option")).toHaveText([
            "10 Results",
            "25 Results",
            "50 Results",
            "100 Results",
            "250 Results",
        ])
        const advancedFilters = page.getByRole("button", { name: "Advanced Filters" })
        await expect(advancedFilters).toHaveAttribute("aria-expanded", "false")
        for (const field of await fields.all()) {
            await expect(field).toHaveCSS("flex-direction", "column")
        }
        for (const code of ["405", "409", "501", "502"]) {
            await expect(page.getByText(code, { exact: true })).toBeVisible()
        }

        await advancedFilters.click()
        await expect(advancedFilters).toHaveAttribute("aria-expanded", "true")
        await expect(fields).toHaveCount(5)
        await expect(page.getByLabel("Since")).toBeVisible()
        await expect(page.getByLabel("Until")).toBeVisible()
        await expect(page.getByRole("searchbox", { name: "ID" })).toBeVisible()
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

        await page.getByRole("button", { name: "Advanced Filters" }).click()
        const requestId = `search-${uniqueTestId()}`
        const requestIdInput = page.getByRole("searchbox", { name: "ID" })
        await requestIdInput.fill(requestId)
        await requestIdInput.press("Enter")
        await expect.poll(() => new URL(page.url()).searchParams.get("requestId")).toBe(requestId)
        await expect.poll(() => queries.some(query => new URLSearchParams(query).get("requestId") === requestId)).toBe(true)
    })
})

