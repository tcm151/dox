import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"

test("keeps keyboard access to editor actions in plain post, thread, and gallery forms", async ({ authenticatedPage: page }) => {
    const editors = [
        { path: "post", field: "Content", upload: "Upload" },
        { path: "thread", field: "Content", upload: "Upload" },
        { path: "image", field: "Markdown", upload: "Browse" },
    ]

    for (const { path, field, upload } of editors) {
        await page.setViewportSize({ width: 1440, height: 960 })
        await page.goto(`/editor/${path}`)
        const fields = page.locator(".editor-fields")
        const body = fields.getByRole("textbox", { name: field, exact: true })
        const text = `Unpublished ${path} editor text.`
        await body.fill(text)
        expect(await fields.evaluate(element => element.scrollHeight - element.clientHeight), `${path} fields fit on desktop`).toBeLessThanOrEqual(1)

        await page.setViewportSize({ width: 390, height: 700 })
        const topics = fields.getByRole("searchbox", { name: "Topics", exact: true })
        await topics.focus()
        await expect(topics).toBeInViewport()

        const footer = page.locator(".editor-stage + footer")
        for (const name of ["Submit", "Preview", upload, "Save"]) {
            await page.keyboard.press("Tab")
            const action = footer.getByRole("button", { name, exact: true })
            await expect(action).toBeFocused()
            await expect(action).toBeInViewport({ ratio: 0.99 })
        }

        const preview = footer.getByRole("button", { name: "Preview", exact: true })
        await preview.press("Enter")
        await expect(page.locator(".editor-stage > .preview .content")).toContainText(text)
        await page.keyboard.press("Enter")
        await expect(body).toBeVisible()
        await expect(body).toHaveValue(text)
    }
})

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
