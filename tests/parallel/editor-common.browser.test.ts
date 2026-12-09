import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"

test("keeps editor titles on one line at the mobile target widths", async ({ authenticatedPage: page }) => {
    const editors = [
        ["/editor/post", "New Post"],
        ["/editor/link", "New Link"],
        ["/editor/thread", "New Thread"],
        ["/editor/image", "New Gallery"],
    ]

    for (const [route, title] of editors) {
        await page.goto(route)
        const header = page.locator(".editor > header")

        for (const width of [390, 400]) {
            await page.setViewportSize({ width, height: 900 })
            const layout = await header.evaluate(element => {
                const title = element.querySelector("h1")!
                const actions = element.querySelector("div.row")!
                const titleBounds = title.getBoundingClientRect()
                const actionsBounds = actions.getBoundingClientRect()
                const text = document.createRange()
                text.selectNodeContents(title)
                return {
                    titleLines: text.getClientRects().length,
                    headerGap: actionsBounds.left - titleBounds.right,
                    actionsRight: actionsBounds.right,
                    headerRight: element.getBoundingClientRect().right,
                    documentFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
                }
            })

            expect(await header.locator("h1").textContent()).toBe(title)
            expect(layout.titleLines, `${route} at ${width}px`).toBe(1)
            expect(layout.headerGap).toBeGreaterThanOrEqual(8)
            expect(layout.actionsRight).toBeLessThanOrEqual(layout.headerRight + 1)
            expect(layout.documentFits).toBe(true)

            const submit = page.getByRole("button", { name: /Submit/ })
            await expect(submit).toBeVisible()
            const submitBounds = await submit.boundingBox()
            expect(submitBounds).toBeTruthy()
            if (submitBounds) {
                expect(submitBounds.x).toBeGreaterThanOrEqual(0)
                expect(submitBounds.x + submitBounds.width).toBeLessThanOrEqual(width)
            }

            if (route === "/editor/image") {
                const browse = page.locator("footer button.active").filter({ hasText: "Browse" })
                await expect(browse).toBeVisible()
                await expect(browse).toBeEnabled()
                await expect(browse.locator("span")).toBeVisible()
            }
        }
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

test("labels the editor fields for assistive technology", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Content", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Bold", exact: true })).toBeVisible()

    await page.goto("/editor/link")
    await expect(page.getByRole("textbox", { name: "Link", exact: true })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Description", exact: true })).toBeVisible()
})
