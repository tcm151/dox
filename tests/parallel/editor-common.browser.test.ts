import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"

test("keeps editor actions reachable by keyboard on mobile", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    await page.goto("/editor/post")
    const body = page.getByRole("textbox", { name: "Content", exact: true })
    const text = "Unpublished editor text."
    await body.fill(text)
    await page.getByRole("searchbox", { name: "Topics", exact: true }).focus()

    const footer = page.locator(".editor-stage + footer")
    for (const name of ["Submit", "Preview", "Upload", "Save"]) {
        await page.keyboard.press("Tab")
        const action = footer.getByRole("button", { name, exact: true })
        await expect(action).toBeFocused()
        await expect(action).toBeInViewport()
    }

    await footer.getByRole("button", { name: "Preview", exact: true }).press("Enter")
    await expect(page.locator(".editor-stage > .preview .content")).toContainText(text)
    await page.keyboard.press("Enter")
    await expect(body).toBeVisible()
    await expect(body).toHaveValue(text)
})

test("opens Drafts when a remembered editor is disabled and blocks direct publishing routes", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")
    await expect(page.getByRole("textbox", { name: "Content", exact: true })).toBeVisible()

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

    await page.goto("/profile/account")
    await page.getByRole("link", { name: "Submit", exact: true }).click()
    await expect(page).toHaveURL(/\/editor\/drafts$/)
    await expect(page.getByRole("heading", { name: "Drafts", exact: true })).toBeVisible()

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
