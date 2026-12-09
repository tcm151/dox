import { expect, test } from "../utils/browser-fixtures"

test("uses the previous link-preview destination color", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/link", route => route.fulfill({
        json: {
            items: [{
                id: "link:appearance-color-test",
                user: { id: "user:appearance-test", name: "Appearance Test", roles: [] },
                title: "Appearance color test",
                description: "A link preview for color validation.",
                url: "https://example.com/",
                preview: {},
                tags: [],
                topics: [],
                comments: [],
                status: "active",
                edited: false,
                time: "2026-01-01T00:00:00.000Z",
                score: 0,
                visits: 0,
                votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
            }],
            pageSize: 20,
            offset: 0,
            more: false,
        },
    }))
    await page.goto("/feed/links")
    const destination = page.locator(".link-preview a.destination").first()
    await expect(destination).toBeVisible()
    await expect(destination).toHaveCSS("color", "rgb(120, 195, 251)")
})
