import type { Page } from "../../shared/types"
import type { PostPreview } from "../../shared/types/previews"
import { expect, test } from "../utils/browser-fixtures"

function isMemberFeed(url: URL) {
    return url.pathname === "/api/feed/following" || url.pathname === "/api/feed/mutuals"
}

test("keeps the configured app and page main landmarks without nested landmarks", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    await expect(page.locator("main#app")).toHaveCount(1)
    await expect(page.locator("main.page")).toHaveCount(1)
    await expect(page.locator("main.page main")).toHaveCount(0)
})

test("preserves the previous colors of common feed elements", async ({ authenticatedPage: page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/feed/home")
    await expect(page.locator(".feed-items .tag.positive").first()).toBeVisible()

    const color = (selector: string, property: "backgroundColor" | "borderColor" | "borderTopColor" | "color") =>
        page.locator(selector).first().evaluate((element, cssProperty) => {
            const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
            if (!context) throw new Error("Unable to create a canvas context for color normalization")
            const style = getComputedStyle(element)
            context.fillStyle = style[cssProperty]
            context.fillRect(0, 0, 1, 1)
            const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
            return `#${[red, green, blue]
                .map(channel => channel.toString(16).padStart(2, "0"))
                .join("")}`
        }, property)

    const assertColor = async (selector: string, property: "backgroundColor" | "borderColor" | "borderTopColor" | "color", value: string, tolerance = 0) => {
        const actual = await color(selector, property)
        const channels = (hex: string) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
        const expectedChannels = channels(value)
        const difference = Math.max(...channels(actual).map((channel, index) =>
                Math.abs(channel - expectedChannels[index]!),
        ))
        expect(difference, `${selector} ${property}: ${actual} vs ${value}`).toBeLessThanOrEqual(tolerance)
    }

    const cssColor = (name: string) => page.locator("html").evaluate((root, variable) => {
        const probe = document.createElement("span")
        probe.style.backgroundColor = `var(${variable})`
        root.append(probe)
        const value = getComputedStyle(probe).backgroundColor
        probe.remove()
        return value
    }, name)

    const refresh = page.locator("header.sorting button.refresh")
    await expect(refresh).toBeVisible()
    await expect(refresh).toHaveCSS("background-color", await cssColor("--primary"))
    await refresh.hover()
    await expect(refresh).toHaveCSS("background-color", await cssColor("--primary-hover"))
    await expect(refresh).toHaveCSS("color", await cssColor("--primary-contrast"))

    const root = page.locator("html")
    const colorMode = await root.getAttribute("data-color-mode")
    await root.evaluate(element => element.setAttribute("data-color-mode", "dark"))
    await refresh.hover()
    await assertColor("button.refresh", "backgroundColor", "#575966", 2)
    if (colorMode) {
        await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), colorMode)
    }
    else {
        await root.evaluate(element => element.removeAttribute("data-color-mode"))
    }
    const expected = [
        [".tabbed-shell > nav.tabstrip a.selected", "backgroundColor", "#575966", 2],
        [".tabbed-shell > nav.tabstrip a.selected", "color", "#e0e0e2", 1],
        [".feed-items .tag.positive", "backgroundColor", "#bef3e4", 0],
        [".feed-items .tag.positive", "color", "#1fad83", 0],
        [".feed-items .tag.misleading", "backgroundColor", "#ffecba", 0],
        [".feed-items .tag.misleading", "color", "#ffbf1a", 0],
        [".feed-items .tag.negative", "backgroundColor", "#fdd7cf", 0],
        [".feed-items .tag.negative", "color", "#f55d3e", 0],
        [".feed-items .tag.info", "backgroundColor", "#d0eafe", 0],
        [".feed-items .tag.info", "color", "#78c3fb", 0],
        [".feed-items .box.background", "backgroundColor", "#c0c2c7", 1],
    ] as const

    for (const [selector, property, value, tolerance = 0] of expected) {
        await expect(page.locator(selector).first()).toBeVisible()
        await assertColor(selector, property, value, tolerance)
    }

    await expect(page.locator(".tabbed-shell > nav.tabstrip"))
        .toHaveCSS("border-top-color", await cssColor("--primary-hover"))

    const newSort = page.locator('header.sorting button[title="New"]').first()
    const selectedSort = page.locator("header.sorting button.selected").first()
    await expect(newSort).toHaveCSS("background-color", await cssColor("--secondary-2"))
    await expect(newSort).toHaveCSS("color", await cssColor("--dark-0"))
    await expect(selectedSort).toHaveCSS("background-color", await cssColor("--secondary-3"))
    await expect(selectedSort).toHaveCSS("color", await cssColor("--light-base"))
    await assertColor('header.sorting button[title="New"]', "backgroundColor", "#e0e0e2", 1)
    await assertColor("header.sorting button.selected", "backgroundColor", "#c0c2c7", 1)
    await assertColor("header.sorting button.selected", "color", "#fafafa")
    await expect(page.locator(".feed-items .tag.secondary.inverted").first()).toHaveCSS("background-color", await cssColor("--secondary-3"))
    await expect(page.locator(".feed-items .tag.secondary.inverted").first()).toHaveCSS("color", await cssColor("--light-base"))
    await assertColor(".feed-items .tag.secondary.inverted", "backgroundColor", "#c0c2c7", 1)
    await assertColor(".feed-items .tag.secondary.inverted", "color", "#fafafa")

    const hoverExpected = [
        [".feed-items .tag.positive", "color", "#bef3e4", 0],
        [".feed-items .tag.positive", "backgroundColor", "#1fad83", 0],
        [".feed-items .tag.misleading", "color", "#ffecba", 0],
        [".feed-items .tag.misleading", "backgroundColor", "#ffbf1a", 0],
        [".feed-items .tag.negative", "color", "#fdd7cf", 0],
        [".feed-items .tag.negative", "backgroundColor", "#f55d3e", 0],
        [".feed-items .tag.info", "color", "#d0eafe", 0],
        [".feed-items .tag.info", "backgroundColor", "#78c3fb", 0],
        [".tabbed-shell > nav.tabstrip a:not(.selected)", "color", "#e0e0e2", 1],
        [".tabbed-shell > nav.tabstrip a:not(.selected)", "backgroundColor", "#575966", 2],
    ] as const

    for (const [selector, property, value, tolerance] of hoverExpected) {
        await page.locator(selector).first().hover()
        await assertColor(selector, property, value, tolerance)
    }

    await newSort.hover()
    await expect(newSort).toHaveCSS("background-color", await cssColor("--secondary-3"))
    await expect(newSort).toHaveCSS("color", await cssColor("--light-base"))

    const metadata = page.locator(".feed-items .tag.secondary.inverted").first()
    await metadata.hover()
    await expect(metadata).toHaveCSS("background-color", await cssColor("--secondary-2"))
    await expect(metadata).toHaveCSS("color", await cssColor("--dark-0"))
    await assertColor(".feed-items .tag.secondary.inverted", "backgroundColor", "#e0e0e2", 1)

    const card = page.locator(".feed-items .hover-shadow").first()
    await card.hover()
    const shadowColor = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        probe.style.color = "color-mix(in srgb, var(--secondary) 6.7%, transparent)"
        root.append(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
        return color
    })
    await expect.poll(() => card.evaluate(element => getComputedStyle(element).boxShadow))
        .toContain(shadowColor)
})

test("uses the previous link-preview destination color", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/link", route => route.fulfill({
        json: {
            items: [{
                id: "link:appearance-color-test",
                user: { id: "user:appearance-color-test", name: "Appearance Test", roles: [] },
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

test("keeps post reply-to hover shading isolated from main content", async ({ authenticatedPage: page }) => {
    const post: PostPreview = {
        id: "post:appearance-reply",
        title: "Reply post",
        content: "Post preview color fixture",
        user: { id: "user:appearance-test", name: "Appearance Test", roles: [] },
        time: "2026-01-01T00:00:00.000Z",
        score: 0,
        visits: 0,
        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        tags: [],
        replyTo: { id: "post:appearance-parent", title: "Parent post", tags: [] },
        topics: [],
        comments: [],
        images: [],
        status: "active",
        edited: false,
        moderation: {},
    }

    await page.route(url => url.pathname === "/api/post", route => route.fulfill({
        json: { items: [post], pageSize: 20, offset: 0, more: false },
    }))
    await page.goto("/feed/posts")

    const reply = page.locator(".feed-items .post .reply-to")
    await expect(reply).toBeVisible()

    const expectedColors = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        root.append(probe)

        const color = (token: string) => {
            probe.style.color = `var(${token})`
            return getComputedStyle(probe).color
        }
        const background = (token: string) => {
            probe.style.backgroundColor = `var(${token})`
            return getComputedStyle(probe).backgroundColor
        }
        const colors = {
            text: color("--light-base"),
            reply: background("--secondary-4"),
            shell: background("--light-3"),
            main: background("--box-surface"),
        }
        probe.remove()
        return colors
    })
    const preview = page.locator(".feed-items .post").first()
    const main = preview.locator(".main")
    await expect(reply).toHaveCSS("color", expectedColors.text)
    await expect(preview).toHaveCSS("background-color", expectedColors.shell)
    await expect(main).toHaveCSS("background-color", expectedColors.main)
    await reply.hover()
    await expect(reply).toHaveCSS("background-color", expectedColors.reply)
    await expect(preview).toHaveCSS("background-color", expectedColors.shell)
    await expect(main).toHaveCSS("background-color", expectedColors.main)
})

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

test("returns to Popular when signing out with Mutuals selected", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/feed/mutuals", async (route) => {
        await route.fulfill({ json: { items: [], pageSize: 20, offset: 0, more: false } })
    })
    // The authenticated fixture shares its server session with other browser tests.
    await page.route(url => url.pathname === "/api/profile/logout", route => route.fulfill({ status: 204 }))
    await page.goto("/feed/home")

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

test.describe("feed loading, empty, and refresh states", () => {
    test("shows pending feed loading before a successful empty result", async ({ authenticatedPage: page }) => {
        await page.goto("/feed/home")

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
            await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Posts" }).click()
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
        await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Posts" }).click()
        await expect(page.getByText("No content matches your visibility preferences.", { exact: true })).toBeVisible()
        await expect(page.getByText("There is nothing here currently.", { exact: true })).toHaveCount(0)
    })

    test("retains loaded feed items after a refresh fails", async ({ authenticatedPage: page }) => {
        await page.goto("/feed/home")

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
})

test("preserves feed order and position after voting while keeping refresh available", async ({ authenticatedPage: page }) => {
    function post(id: string, title: string): PostPreview {
        return {
            id: `post:vote-retention-${id}`,
            title,
            content: "Feed voting retention fixture",
            user: { id: "user:vote-retention", name: "Vote Retention", roles: [] },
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

    const feedRequests: Array<{ sortBy: string, offset: number }> = []
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.route(url => url.pathname === "/api/post", async (route) => {
        const url = new URL(route.request().url())
        const sortBy = url.searchParams.get("sortBy") ?? "hot"
        const offset = Number(url.searchParams.get("offset") ?? 0)
        feedRequests.push({ sortBy, offset })

        const newFirstPageLoads = feedRequests.filter(request => request.sortBy === "new" && request.offset === 0).length
        let items: PostPreview[]
        let more = false
        if (sortBy === "top") {
            items = [post("top-result", "Top feed result")]
        }
        else if (sortBy === "new" && offset === 0 && newFirstPageLoads > 1) {
            items = [post("refreshed-new", "Refreshed New feed")]
        }
        else if (offset === 0) {
            items = Array.from({ length: 20 }, (_, index) =>
                post(`${sortBy}-${index}`, `${sortBy} feed item ${index}`),
            )
            more = true
        }
        else {
            items = [post("new-page-20", "New feed item 20"), post("new-page-21", "New feed item 21")]
        }

        await route.fulfill({
            json: { items, pageSize: 20, offset, more } satisfies Page<PostPreview>,
        })
    })
    await page.route(url => url.pathname === "/api/vote/post:vote-retention-new-19/positive", route =>
        route.fulfill({ status: 204 }),
    )
    await page.route(url => url.pathname === "/api/vote/post:vote-retention-new-19/reset", route =>
        route.fulfill({ status: 204 }),
    )

    await page.goto("/feed/search")
    await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Posts" }).click()

    const hotSort = page.locator('header.sorting button[title="Hot"]')
    await hotSort.click()
    await expect(hotSort).toHaveClass(/\bselected\b/)
    const newSort = page.locator('header.sorting button[title="New"]')
    await newSort.click()
    await expect(newSort).toHaveClass(/\bselected\b/)

    const titles = page.locator(".feed-items .post h3.title")
    await expect(titles).toHaveCount(20)
    await page.getByRole("button", { name: "Load More" }).click()
    await expect(titles).toHaveCount(22)
    const displayedTitles = await titles.allTextContents()

    const target = page.locator(".feed-items .post").nth(19)
    const voteButton = target.locator(".tag.positive")
    await target.scrollIntoViewIfNeeded()
    const scrollBeforeVote = await page.evaluate(() => window.scrollY)
    const requestsBeforeVote = feedRequests.length
    const voteResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname === "/api/vote/post:vote-retention-new-19/positive",
    )
    await Promise.all([voteResponse, voteButton.click()])
    await expect(voteButton).toHaveClass(/\bvoted\b/)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))

    expect(feedRequests).toHaveLength(requestsBeforeVote)
    await expect(titles).toHaveText(displayedTitles)
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBeforeVote)

    const resetResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname === "/api/vote/post:vote-retention-new-19/reset",
    )
    await Promise.all([resetResponse, voteButton.click()])
    await expect(voteButton).not.toHaveClass(/\bvoted\b/)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(feedRequests).toHaveLength(requestsBeforeVote)
    await expect(titles).toHaveText(displayedTitles)
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBeforeVote)

    const newRefreshesBefore = feedRequests.filter(request => request.sortBy === "new" && request.offset === 0).length
    await page.getByRole("button", { name: "Refresh feed" }).click()
    await expect(titles.first()).toHaveText("Refreshed New feed")
    await expect.poll(() =>
        feedRequests.filter(request => request.sortBy === "new" && request.offset === 0).length,
    ).toBe(newRefreshesBefore + 1)

    const topSort = page.locator('header.sorting button[title="Top"]')
    await topSort.click()
    await expect(topSort).toHaveClass(/\bselected\b/)
    await expect(titles.first()).toHaveText("Top feed result")
})

test("adapts feed tabs and sorting controls to narrow viewports", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    const tabstrip = page.locator(".tabbed-shell > nav.tabstrip")

    for (const width of [390, 400, 768]) {
        await page.setViewportSize({ width, height: 900 })
        await expect(tabstrip).toHaveClass(/\bcompact\b/)
        await expect(tabstrip.locator('a[title="Search"] span')).toBeHidden()
        await expect(tabstrip.locator('a[title="Home"] span')).toBeVisible()
        await expect.poll(() => tabstrip.evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true)
        for (const name of ["New", "Hot", "Top"]) {
            await expect(page.getByRole("button", { name, exact: true })).toBeVisible()
        }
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

