import type { Page } from "../../shared/types"
import type { PostPreview } from "../../shared/types/previews"
import { expect, test } from "../utils/browser-fixtures"

function isMemberFeed(url: URL) {
    return url.pathname === "/api/feed/following" || url.pathname === "/api/feed/mutuals"
}

test("isolates Home feed results and pagination when switching types", async ({ authenticatedPage: page }) => {
    function post(id: string, title: string): PostPreview {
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
            moderation: {},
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
        const result: Page<PostPreview> = {
            items: response === "empty" ? [] : [post(`${feed}-${pageNumber}`, `${feed} page ${pageNumber}`)],
            pageSize: 20,
            offset: Number(offset),
            more: response === "items" && pageNumber === 1,
        }
        await route.fulfill({ json: result })
    })

    // Navigate to Home on the client so Playwright can intercept the feed and pin requests.
    await page.goto("/feed/search")
    await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Home", exact: true }).click()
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
