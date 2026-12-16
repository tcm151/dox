import { expect, test } from "../utils/browser-fixtures"

function isMemberFeed(url: URL) {
    return url.pathname === "/api/feed/following" || url.pathname === "/api/feed/mutuals"
}

test("keeps signed-out Home on Popular despite a cached member feed", async ({ page }) => {
    const memberRequests: string[] = []
    const hydrationErrors: string[] = []
    page.on("request", (request) => {
        if (isMemberFeed(new URL(request.url()))) memberRequests.push(request.url())
    })
    page.on("console", (message) => {
        if (message.text().includes("Hydration completed but contains mismatches")) hydrationErrors.push(message.text())
    })

    await page.goto("/feed/home")
    const popular = page.getByRole("button", { name: /^popular$/i })
    const sample = page.locator(".feed-items").getByRole("heading", { name: "Browser suite sample post", exact: true })
    await expect(popular).toBeDisabled()
    await expect(sample).toBeVisible()

    for (const feedType of ["following", "mutuals"]) {
        await page.evaluate((type) => {
            sessionStorage.setItem("cache:user:temp", JSON.stringify({ "feed.type": type }))
        }, feedType)
        await page.reload()
        await expect(popular).toBeDisabled()
        await expect(sample).toBeVisible()
    }

    expect(memberRequests).toEqual([])
    expect(hydrationErrors).toEqual([])
})

test("shows About and Contact links from the feed layout", async ({ page }) => {
    await page.goto("/feed/posts")

    const footer = page.locator("footer")
    const siteNavbar = page.locator("body > main > nav").first()
    const feedSubnav = page.locator("main.page .tabbed-shell > nav")
    const lastPost = page.locator(".feed-items > li article").last()
    await expect(lastPost).toBeVisible()
    const lastPostBottom = await lastPost.evaluate(post => post.getBoundingClientRect().bottom)
    const footerTop = await footer.evaluate(element => element.getBoundingClientRect().top)
    expect(footerTop).toBeGreaterThan(lastPostBottom)
    await footer.scrollIntoViewIfNeeded()
    await expect(footer).toBeInViewport()
    await expect(siteNavbar).toBeInViewport()
    await expect(feedSubnav).toBeInViewport()
    await expect(footer.getByRole("link", { name: "About", exact: true })).toHaveAttribute("href", "/about")
    await expect(footer.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("href", "/contact")
})

test("returns to Popular when signing out with Mutuals selected", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/feed/mutuals", async (route) => {
        await route.fulfill({ json: { items: [], pageSize: 20, offset: 0, more: false } })
    })
    // The authenticated fixture shares its server session with other browser tests.
    await page.route(url => url.pathname === "/api/profile/logout", route => route.fulfill({ status: 204 }))
    await page.goto("/feed/home")

    await page.getByRole("button", { name: /^popular$/i }).click()
    await page.getByRole("button", { name: /^following$/i }).click()
    const mutuals = page.getByRole("button", { name: /^mutuals$/i })
    await expect(mutuals).toBeVisible()
    const emptyStates = page.locator(".feed-items li.empty-state")
    await expect(emptyStates).toHaveCount(1)
    await expect(emptyStates).toBeVisible()

    const memberRequests: string[] = []
    page.on("request", (request) => {
        if (isMemberFeed(new URL(request.url()))) memberRequests.push(request.url())
    })

    await page.locator("nav button[title='Logout']").click()
    await expect(page.getByRole("button", { name: /^popular$/i })).toBeDisabled()
    await expect(page.locator(".feed-items").getByRole("heading", { name: "Browser suite sample post", exact: true })).toBeVisible()
    expect(memberRequests).toEqual([])
})

test("retains loaded Home feed items after a refresh fails", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    let requests = 0
    const feedItems = page.locator("ul.feed-items > li")
    await expect(feedItems.first()).toBeVisible()
    await expect(page.locator(".feed-items .empty-state")).toHaveCount(0)
    const loadedItemCount = await feedItems.count()
    expect(loadedItemCount).toBeGreaterThan(0)

    await page.route(url => url.pathname === "/api/feed/popular", async (route) => {
        requests++
        await route.fulfill({
            status: 400,
            contentType: "application/json",
            headers: { "x-request-id": "feed-refresh-failure" },
            body: JSON.stringify({ statusCode: 400, statusMessage: "Simulated feed refresh failure" }),
        })
    })

    const refreshButton = page.locator("button.refresh")
    await refreshButton.click()
    await expect.poll(() => requests).toBe(1)
    await expect(feedItems).toHaveCount(loadedItemCount)
    await expect(feedItems.first()).toBeVisible()
    await expect(page.locator(".feed-items .empty-state")).toHaveCount(0)
    await expect(page.locator(".hint.danger")).toBeVisible()
})
