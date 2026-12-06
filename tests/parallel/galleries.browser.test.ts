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
