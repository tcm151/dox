import type { Page } from "../../shared/types"
import type { PostPreview } from "../../shared/types/previews"
import { expect, test } from "../utils/browser-fixtures"

test("uses secondary colors and shell radius for post reply-to headers", async ({ authenticatedPage: page }) => {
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
    const preview = page.locator(".feed-items .post").first()
    const main = preview.locator(".main")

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
            text: color("--secondary"),
            resting: background("--light-2"),
            hoverText: color("--secondary-contrast"),
            hover: background("--secondary"),
            shell: background("--light-3"),
            main: background("--box-surface"),
        }
        probe.remove()
        return colors
    })
    await expect(reply).toHaveCSS("color", expectedColors.text)
    await expect(reply).toHaveCSS("background-color", expectedColors.resting)
    await expect(preview).toHaveCSS("background-color", expectedColors.shell)
    await expect(main).toHaveCSS("background-color", expectedColors.main)
    const shellRadius = await preview.evaluate(element => getComputedStyle(element).borderTopLeftRadius)
    await expect(reply).toHaveCSS("border-top-left-radius", shellRadius)
    await expect(reply).toHaveCSS("border-top-right-radius", shellRadius)
    await reply.hover()
    await expect(reply).toHaveCSS("color", expectedColors.hoverText)
    await expect(reply).toHaveCSS("background-color", expectedColors.hover)
    await expect(preview).toHaveCSS("background-color", expectedColors.shell)
    await expect(main).toHaveCSS("background-color", expectedColors.main)
})

test("shows pending Posts loading before a successful empty result", async ({ authenticatedPage: page }) => {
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

test("distinguishes content filtered by visibility preferences from an empty Posts feed", async ({ authenticatedPage: page }) => {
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
