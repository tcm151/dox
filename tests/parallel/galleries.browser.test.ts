import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"

test.describe("gallery detail", () => {
    test("hides gallery options from guests", async ({ page, exampleData }) => {
        await page.goto(`/gallery/${extractId(exampleData.galleries[0])}`)
        await expect(page.locator(".gallery")).toBeVisible()
        await expect(page.getByRole("button", { name: "Options" })).toHaveCount(0)
    })

    test("uses image descriptions as alt text on gallery details", async ({ page, exampleData }) => {
        await page.goto(`/gallery/${extractId(exampleData.galleries[0])}`)
        await expect(page.getByRole("img", { name: "A descriptive browser fixture image." }))
            .toHaveAttribute("alt", "A descriptive browser fixture image.")
    })

    test("fits a short gallery into the page space below a taller navbar", async ({ page, exampleData }) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const imagePath = `/cdn/image/${extractId(exampleData.images[0])}`
        await page.route(url => url.pathname === imagePath, route => route.fulfill({
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180"/></svg>',
        }))
        await page.goto(`/gallery/${extractId(exampleData.galleries[0])}`)
        const navbar = page.locator("#app > nav.tabstrip")
        await navbar.evaluate(element => { element.style.minHeight = "6rem" })

        const gallery = page.locator(".gallery")
        const image = gallery.locator(".mosaic img")
        await expect.poll(() => image.evaluate(element => element instanceof HTMLImageElement && element.naturalWidth > 0)).toBe(true)
        await expect.poll(() => gallery.evaluate(element => {
            const viewport = element.closest("main.page")
            if (!viewport) throw new Error("The gallery has no page viewport.")

            const bottom = element.getBoundingClientRect().bottom
            const margin = Number.parseFloat(getComputedStyle(element).marginBottom)
            return Math.abs(bottom + margin - viewport.getBoundingClientRect().bottom)
        })).toBeLessThan(1)
    })

    test("shows gallery edit and hides self-award actions from its owner", async ({ authenticatedPage, exampleData }) => {
        await authenticatedPage.goto(`/gallery/${extractId(exampleData.galleries[0])}`)
        const galleryDetail = authenticatedPage.locator(".gallery")
        await expect(galleryDetail).toBeVisible()
        const optionsAction = galleryDetail.locator("button:has(.fa-ellipsis)")
        await expect(optionsAction).toHaveAccessibleName("Options")
        await optionsAction.click()
        const options = authenticatedPage.getByRole("dialog")
        await expect(options.getByRole("button", { name: "Edit" })).toBeVisible()
        await expect(options.getByRole("button", { name: "Award" })).toHaveCount(0)
        await options.getByRole("button", { name: "Edit" }).click()

        await expect(galleryDetail.locator("textarea")).toBeVisible()
        await authenticatedPage.getByRole("button", { name: "Cancel" }).click()
        await expect(galleryDetail.locator("textarea")).toHaveCount(0)
    })
})
