import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"

test("blocks direct post and thread editor routes when publishing is disabled", async ({ authenticatedPage: page }) => {
    await page.route("**/api/settings/default", async (route) => {
        const response = await route.fetch()
        expect(response.ok()).toBe(true)
        const settings = await response.json() as AppSettings
        await route.fulfill({
            response,
            json: {
                ...settings,
                posts: { ...settings.posts, enabled: false },
                threads: { ...settings.threads, enabled: false },
            },
        })
    })
    await page.goto("/editor/post")
    await expect(page.getByRole("heading", { name: "New Post" })).toHaveCount(0)

    await page.goto("/editor/thread")
    await expect(page.getByRole("heading", { name: "New Thread" })).toHaveCount(0)
})

test("hides the Gallery editor tab when gallery publishing requires disabled image uploads", async ({ authenticatedPage: page }) => {
    await page.route("**/api/settings/default", async (route) => {
        const response = await route.fetch()
        expect(response.ok()).toBe(true)
        const settings = await response.json() as AppSettings
        await route.fulfill({
            response,
            json: {
                ...settings,
                publications: { ...settings.publications, enabled: false },
                media: {
                    ...settings.media,
                    images: { ...settings.media.images, enabled: false },
                    gallery: { ...settings.media.gallery, enabled: true },
                },
            },
        })
    })

    await page.goto("/editor/drafts")
    const tabs = page.locator(".tabbed-shell > nav.tabstrip")
    await expect(tabs.getByRole("link", { name: "Drafts", exact: true })).toBeVisible()
    await expect(tabs.getByRole("link", { name: "Gallery", exact: true })).toHaveCount(0)
})
