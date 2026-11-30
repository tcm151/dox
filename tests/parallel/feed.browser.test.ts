import type { FeedPage, Post } from "../../shared/types"
import { expect, test } from "../utils/browser-fixtures"

function isMemberFeed(url: URL) {
    return url.pathname === "/api/feed/following" || url.pathname === "/api/feed/mutuals"
}

test("isolates Home feed results and pagination when switching types", async ({ authenticatedPage: page }) => {
    function post(id: string, title: string): Post<string[]> {
        return {
            id: `post:feed-switch-${id}`,
            title,
            content: "Home feed switching fixture",
            user: { id: "user:feed-switch-author", name: "Feed Switch Author", roles: [] },
            time: "2026-01-01T00:00:00.000Z",
            score: 0,
            visits: 0,
            votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
            tags: [],
            topics: [],
            comments: [],
            images: [],
            status: "active",
            edited: false,
        }
    }

    let followingResponse: "items" | "delayed" | "empty" | "error" = "items"
    let releaseStaleResponse = () => {}
    const staleResponseGate = new Promise<void>(resolve => { releaseStaleResponse = resolve })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.route(url => url.pathname === "/api/feed/pinned", route => route.fulfill({
        json: [{ id: "pin:feed-switch", item: post("pin", "Pinned across feed switches") }],
    }))
    await page.route(url => url.pathname === "/api/feed/popular" || isMemberFeed(url), async (route) => {
        const url = new URL(route.request().url())
        const offset = url.searchParams.get("offset")
        if (offset !== "0" && offset !== "20") {
            await route.fulfill({ status: 400, json: { statusMessage: `Unexpected feed offset ${offset}` } })
            return
        }

        let feed = "Popular"
        if (url.pathname === "/api/feed/following") feed = "Following"
        else if (url.pathname === "/api/feed/mutuals") feed = "Mutuals"
        const response = feed === "Following" ? followingResponse : "items"
        if (response === "error") {
            await route.fulfill({ status: 400, json: { statusMessage: "Simulated Following feed failure" } })
            return
        }
        if (response === "delayed") await staleResponseGate

        const pageNumber = offset === "0" ? 1 : 2
        const result: FeedPage<Post<string[]>> = {
            items: response === "empty" ? [] : [post(`${feed}-${pageNumber}`, `${feed} page ${pageNumber}`)],
            pageSize: 20,
            offset: Number(offset),
            more: response === "items" && pageNumber === 1,
        }
        await route.fulfill({ json: result })
    })

    // Navigate to Home on the client so Playwright can intercept the feed and pin requests.
    await page.goto("/feed/search")
    await page.locator("article.tabbed-shell > nav.tabstrip").getByRole("link", { name: "Home", exact: true }).click()
    const feedItems = page.locator(".feed-items")
    const titles = feedItems.getByRole("heading")
    const pinned = page.locator(".post.pinned").getByRole("heading", { name: "Pinned across feed switches", exact: true })
    const popular = page.getByRole("button", { name: /^popular$/i })
    const following = page.getByRole("button", { name: /^following$/i })
    const mutuals = page.getByRole("button", { name: /^mutuals$/i })
    const loadMore = page.getByRole("button", { name: "Load More" })

    await expect(titles).toHaveText(["Popular page 1"])
    await expect(pinned).toBeVisible()
    const documentRequests: string[] = []
    page.on("request", (request) => {
        if (request.resourceType() === "document") documentRequests.push(request.url())
    })

    try {
        await loadMore.click()
        await expect(titles).toHaveText(["Popular page 1", "Popular page 2"])

        await popular.click()
        await expect(titles).toHaveText(["Following page 1"])
        await loadMore.click()
        await expect(titles).toHaveText(["Following page 1", "Following page 2"])
        await following.click()
        await expect(titles).toHaveText(["Mutuals page 1"])
        await mutuals.click()
        await expect(titles).toHaveText(["Popular page 1"])

        followingResponse = "delayed"
        const [staleRequest] = await Promise.all([
            page.waitForRequest(request => new URL(request.url()).pathname === "/api/feed/following"),
            popular.click(),
        ])
        await expect(feedItems.getByRole("status")).toHaveText("Loading feed...")
        await expect(titles).toHaveCount(0)
        await following.click()
        await mutuals.click()
        await expect(titles).toHaveText(["Popular page 1"])
        releaseStaleResponse()
        const staleResponse = await staleRequest.response()
        await staleResponse?.finished()
        await expect(titles).toHaveText(["Popular page 1"])

        followingResponse = "empty"
        await popular.click()
        await expect(feedItems.getByText("There is nothing here currently.", { exact: true })).toBeVisible()
        await expect(titles).toHaveCount(0)

        await following.click()
        await mutuals.click()
        await expect(titles).toHaveText(["Popular page 1"])
        followingResponse = "error"
        await popular.click()
        await expect(feedItems.getByRole("alert")).toContainText("Unable to load this feed.")
        await expect(titles).toHaveCount(0)
        await expect(pinned).toBeVisible()
        expect(documentRequests).toEqual([])
    }
    finally {
        releaseStaleResponse()
    }
})

test("keeps signed-out Home on Popular with a remembered member feed", async ({ page }) => {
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

test("returns to Popular when signing out with Mutuals selected", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/feed/mutuals", async (route) => {
        await route.fulfill({ json: { items: [], pageSize: 20, offset: 0, more: false } })
    })
    // The authenticated fixture shares its server session with other browser tests.
    await page.route(url => url.pathname === "/api/profile/logout", route => route.fulfill({ status: 204 }))

    await page.getByRole("button", { name: /^popular$/i }).click()
    await page.getByRole("button", { name: /^following$/i }).click()
    await expect(page.getByRole("button", { name: /^mutuals$/i })).toBeVisible()
    await expect(page.locator(".feed-items").getByText("There is nothing here currently.", { exact: true })).toBeVisible()

    const memberRequests: string[] = []
    page.on("request", (request) => {
        if (isMemberFeed(new URL(request.url()))) memberRequests.push(request.url())
    })

    await page.locator("nav button[title='Logout']").click()
    await expect(page.getByRole("button", { name: /^popular$/i })).toBeDisabled()
    await expect(page.locator(".feed-items").getByRole("heading", { name: "Browser suite sample post", exact: true })).toBeVisible()
    expect(memberRequests).toEqual([])
})

test("shows pending feed loading before a successful empty result", async ({ authenticatedPage: page }) => {
    let signalRequest = () => {}
    let releaseResponse = () => {}
    const requestStarted = new Promise<void>(resolve => { signalRequest = resolve })
    const responseGate = new Promise<void>(resolve => { releaseResponse = resolve })

    await page.route(url => url.pathname === "/api/post", async (route) => {
        signalRequest()
        await responseGate
        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ items: [], pageSize: 20, offset: 0, more: false }),
        })
    })

    try {
        await page.locator("nav.tabstrip").getByRole("link", { name: "Posts" }).click()
        await requestStarted
        await expect(page.locator(".feed-items").getByRole("status")).toHaveText("Loading feed...")
        await expect(page.getByText("There is nothing here currently.")).toHaveCount(0)

        releaseResponse()
        await expect(page.getByText("There is nothing here currently.", { exact: true })).toBeVisible()
        await expect(page.locator(".feed-items").getByRole("status")).toHaveCount(0)
    }
    finally {
        releaseResponse()
    }
})

test("distinguishes content filtered by visibility preferences from an empty feed", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/profile/settings", async (route) => {
        const response = await route.fetch()
        const settings = await response.json() as {
            content: { visibility: Record<string, string> }
        }
        settings.content.visibility.nsfw = "filter"
        await route.fulfill({ response, json: settings })
    })

    await page.goto("/profile/filters")
    await expect(page.locator("select[name='content.visibility.nsfw']")).toHaveValue("filter")

    await page.route(url => url.pathname === "/api/post", async (route) => {
        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
                items: [{ id: "post:visibility-filtered", tags: ["nsfw"] }],
                pageSize: 20,
                offset: 0,
                more: false,
            }),
        })
    })

    await page.locator("nav a.title").click()
    await page.locator("nav.tabstrip").getByRole("link", { name: "Posts" }).click()
    await expect(page.getByText("No content matches your visibility preferences.", { exact: true })).toBeVisible()
    await expect(page.getByText("There is nothing here currently.", { exact: true })).toHaveCount(0)
})

test("retains loaded feed items after a refresh fails", async ({ authenticatedPage: page }) => {
    let requests = 0
    await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
    await expect(page.locator(".feed-items .empty-state")).toHaveCount(0)
    const feedItems = page.locator("ul.feed-items > li")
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
    await expect(refreshButton).toHaveAccessibleName("Refresh feed")
    await refreshButton.click()
    await expect.poll(() => requests).toBe(1)
    await expect(feedItems).toHaveCount(loadedItemCount)
    await expect(feedItems.first()).toBeVisible()
    await expect(page.locator(".feed-items .empty-state")).toHaveCount(0)
    await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
    await expect(page.locator(".hint.danger")).toBeVisible()
})

test("adapts feed tabs and sorting controls to narrow viewports", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    const tabstrip = page.locator("nav.tabstrip.wide")

    for (const width of [390, 400, 768]) {
        await page.setViewportSize({ width, height: 900 })
        await expect(tabstrip).toHaveClass(/\bcompact\b/)
        await expect(tabstrip.locator('a[title="Search"] span')).toBeHidden()
        await expect(tabstrip.locator('a[title="Home"] span')).toBeVisible()
        await expect.poll(() => tabstrip.evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true)
        await expect.poll(() => page.evaluate(() =>
            document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        )).toBe(true)
        await expect.poll(() => page.locator("header.sorting button").evaluateAll(buttons =>
            buttons.every((button) => {
                const bounds = button.getBoundingClientRect()
                return bounds.left >= 0 && bounds.right <= window.innerWidth
            }),
        )).toBe(true)
    }

    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(tabstrip).not.toHaveClass(/\bcompact\b/)
    await expect(tabstrip.locator('a[title="Search"] span')).toBeVisible()
    await expect.poll(() => tabstrip.evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true)
    await expect.poll(() => page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    )).toBe(true)
    await expect.poll(() => page.locator("header.sorting button").evaluateAll(buttons =>
        buttons.every((button) => {
            const bounds = button.getBoundingClientRect()
            return bounds.left >= 0 && bounds.right <= window.innerWidth
        }),
    )).toBe(true)
})

