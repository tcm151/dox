import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"
import type { AppSettings, Page, Pin, Post } from "../../shared/types"
import type { PostPreview } from "../../shared/types/previews"

test.describe("feed content", () => {
    test("renders and navigates the home and posts feeds with shared sample data", async ({ page, exampleServer }) => {
        expect(exampleServer.users.postAuthor.user.name).toMatch(/^Example/)
        await page.goto("/feed/home")

        await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
        const samplePost = page.locator(".post.clickable").filter({ hasText: "Browser suite sample post" })
        await expect(samplePost.locator(".content-preview")).toContainText("A representative post seeded for browser integration tests.")
        await expect(page.getByTitle("New")).toBeVisible()
        await page.getByTitle("Hot").click()
        await expect(page.getByTitle("Hot")).toHaveClass(/selected/)

        await page.getByRole("link", { name: /Posts/ }).click()
        await expect(page).toHaveURL(/\/feed\/posts$/)
        await expect(page.locator("header.sorting")).toBeVisible()
        await expect(page.locator("header.sorting button:has(.fa-feather)")).toBeVisible()
        await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
    })

    test("hides posts from a muted topic in the dedicated posts feed", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        const uniqueId = uniqueTestId()
        const title = `Muted topic browser ${uniqueId}`
        const topic = `topic:mutedTopicBrowser${uniqueId.slice(0, 8)}`
        const accessToken = authenticatedSession.accessToken
        const authorToken = exampleServer.users.postAuthor.accessToken
        let postId: string | undefined
        let filterApplied = false

        try {
            const createResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: authorToken },
                data: {
                    title,
                    content: "A unique post for the dedicated-feed browser check.",
                    topics: [topic],
                    images: [],
                },
            })
            expect(createResponse.ok()).toBe(true)
            postId = extractId(await createResponse.text())

            await page.goto("/feed/posts")
            const post = page.locator(".post.clickable").filter({ hasText: title })
            await expect(post).toBeVisible()

            const muteResponse = await page.request.post(apiUrl("/api/profile/filters/mute"), {
                headers: { Authorization: accessToken },
                data: { target: topic },
            })
            expect(muteResponse.ok()).toBe(true)
            filterApplied = true

            await page.locator("button.refresh").click()
            await expect(post).toHaveCount(0)
        }
        finally {
            if (filterApplied) {
                const unmuteResponse = await page.request.post(apiUrl("/api/profile/filters/unmute"), {
                    headers: { Authorization: accessToken },
                    data: { target: topic },
                })
                expect(unmuteResponse.ok()).toBe(true)
            }
            if (postId) {
                const cleanupPostResponse = await databaseQuery(accessToken, `DELETE post:${postId};`)
                expect(cleanupPostResponse.ok()).toBe(true)

                const cleanupTopicResponse = await databaseQuery(accessToken, `DELETE ${topic};`)
                expect(cleanupTopicResponse.ok()).toBe(true)
            }
        }
    })

    test("renders a plain-text excerpt of the beginning of the post", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
        const uniqueId = uniqueTestId()
        const title = `Markdown excerpt ${uniqueId}`
        const content = [
            "# Preview heading",
            "First **bold** sentence with [reference link][ref].",
            "Second _italic_ sentence.",
            "Third `inline code` sentence.",
            "Fourth sentence should not appear.",
            "",
            "Padding ".repeat(80),
            "[ref]: https://example.invalid/reference",
        ].join("\n")
        const accessToken = authenticatedSession.accessToken
        let postId: string | undefined

        try {
            const response = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: { title, content, topics: [], images: [] },
            })
            expect(response.ok()).toBe(true)
            postId = extractId(await response.text())

            await page.goto("/feed/home")
            const preview = page.locator(".post.clickable").filter({ hasText: title }).locator(".content-preview")
            await expect(preview).toContainText("First bold sentence with reference link. Second italic sentence. Third inline code sentence.")
        }
        finally {
            if (postId) {
                const response = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                    headers: { Authorization: accessToken },
                })
                expect(response.ok()).toBe(true)
            }
        }
    })

    test("renders link previews in the home feed", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        const uniqueId = uniqueTestId()
        const title = `Feed link browser ${uniqueId}`
        const description = `Feed metadata description ${uniqueId}`
        const accessToken = authenticatedSession.accessToken
        const userId = authenticatedSession.user.id
        let created = false

        try {
            const createResponse = await databaseQuery(accessToken, `CREATE ONLY link:feedBrowser${uniqueId} SET user = ${userId}, title = ${JSON.stringify(title)}, url = "https://example.invalid/article", preview = { title: "Feed publisher title", description: ${JSON.stringify(description)} }, topics = [];`)
            expect(createResponse.ok()).toBe(true)
            created = true

            await page.goto("/feed/home")
            const preview = page.locator(".link-preview").filter({ hasText: title })
            await expect(preview).toBeVisible()
            await expect(preview.getByText(description, { exact: false })).toBeVisible()
        }
        finally {
            if (created) {
                const deleteResponse = await databaseQuery(accessToken, `DELETE link:feedBrowser${uniqueId};`)
                expect(deleteResponse.ok()).toBe(true)
            }
        }
    })

})

test.describe("feed scroll restoration", () => {
    test("restores the search feed scroll and loaded page after returning from a post", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        const marker = `feedScroll${uniqueTestId(12)}`
        const accessToken = authenticatedSession.accessToken
        const postIds: string[] = []
        const authors = Object.values(exampleServer.users)
            .filter(author => author.user.name.startsWith("Example"))
        const searchOffsets: string[] = []

        if (!authors.length) throw new Error("The shared example server has no post authors for scroll restoration.")

        await page.setViewportSize({ width: 1000, height: 600 })
        page.on("request", (request) => {
            const url = new URL(request.url())
            if (url.pathname === "/api/feed/search" && url.searchParams.get("text") === marker) {
                searchOffsets.push(url.searchParams.get("offset") ?? "0")
            }
        })

        try {
            for (let index = 0; index < 22; index++) {
                const author = authors[index % authors.length]!
                const response = await page.request.post(apiUrl("/api/post/add"), {
                    headers: { Authorization: author.accessToken },
                    data: {
                        title: `${marker} post ${index}`,
                        content: `Search scroll restoration fixture ${marker}`,
                        topics: [],
                        images: [],
                    },
                })
                if (!response.ok()) {
                    throw new Error(`Failed to create a search scroll post (${response.status()}): ${await response.text()}`)
                }

                const postId = extractId(await response.text())
                if (!postId) throw new Error("The search scroll post did not return an ID.")
                postIds.push(postId)
            }

            await page.goto("/feed/search")
            const textFilter = page.getByRole("searchbox", { name: "Filter Text" })
            const searchResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search" && url.searchParams.get("text") === marker
            })
            await textFilter.fill(marker)
            await page.getByRole("button", { name: "Search" }).click()
            const searchResponse = await searchResponsePromise
            expect(searchResponse.ok()).toBe(true)

            const results = page.locator(".feed-items .post.clickable")
            await expect(results).toHaveCount(20)
            const loadMoreResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search"
                    && url.searchParams.get("text") === marker
                    && url.searchParams.get("offset") === "20"
            })
            const [loadMoreResponse] = await Promise.all([
                loadMoreResponsePromise,
                page.getByRole("button", { name: "Load More" }).click(),
            ])
            expect(loadMoreResponse.ok()).toBe(true)
            await expect(results).toHaveCount(postIds.length)

            const scroller = page.locator("div.page.column.inline.f-1")
            const scrollTop = () => scroller.evaluate(element => element.scrollTop)
            await scroller.evaluate(element => element.scrollTop = 0)
            await expect.poll(() => scroller.evaluate(element => element.scrollHeight - element.clientHeight))
                .toBeGreaterThan(0)
            await scroller.hover()
            await page.mouse.wheel(0, 300)
            await expect.poll(scrollTop).toBeGreaterThan(0)

            const target = results.nth(6).getByRole("heading")
            await target.scrollIntoViewIfNeeded()
            const previousScroll = await scrollTop()
            expect(previousScroll).toBeGreaterThan(0)
            const searchUrl = page.url()
            await target.click()
            await expect(page).toHaveURL(/\/post\/[^/]+$/)
            await expect(page.locator("section.post")).toBeVisible()

            await page.goBack()
            await expect(page).toHaveURL(searchUrl)
            await expect(results).toHaveCount(postIds.length)
            await expect.poll(scrollTop).toBe(previousScroll)
            expect(searchOffsets).toEqual(["0", "20"])
        }
        finally {
            for (const postId of postIds) {
                const response = await databaseQuery(accessToken, `DELETE post:${postId};`)
                if (!response.ok()) {
                    throw new Error(`Failed to delete search scroll post ${postId} (${response.status()}).`)
                }
            }
        }
    })

    test("keeps search scroll and results scoped to each query", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        const firstMarker = `feedQuery${uniqueTestId(10)}First`
        const secondMarker = `feedQuery${uniqueTestId(10)}Second`
        const markers = [firstMarker, secondMarker]
        const accessToken = authenticatedSession.accessToken
        const postIds: string[] = []
        const authors = Object.values(exampleServer.users)
            .filter(author => author.user.name.startsWith("Example"))
        const searchOffsets = new Map<string, string[]>(markers.map(marker => [marker, []]))

        if (!authors.length) throw new Error("The shared example server has no post authors for query scoping.")

        await page.setViewportSize({ width: 1000, height: 600 })
        page.on("request", (request) => {
            const url = new URL(request.url())
            const marker = url.searchParams.get("text")
            if (url.pathname === "/api/feed/search" && marker && searchOffsets.has(marker)) {
                searchOffsets.get(marker)!.push(url.searchParams.get("offset") ?? "0")
            }
        })

        try {
            for (const marker of markers) {
                for (let index = 0; index < 6; index++) {
                    const author = authors[index % authors.length]!
                    const response = await page.request.post(apiUrl("/api/post/add"), {
                        headers: { Authorization: author.accessToken },
                        data: {
                            title: `${marker} post ${index}`,
                            content: `Query-scoped scroll fixture ${marker}`,
                            topics: [],
                            images: [],
                        },
                    })
                    if (!response.ok()) {
                        throw new Error(`Failed to create a query-scoped search post (${response.status()}): ${await response.text()}`)
                    }

                    const postId = extractId(await response.text())
                    if (!postId) throw new Error("The query-scoped search post did not return an ID.")
                    postIds.push(postId)
                }
            }

            await page.goto("/feed/search")
            const textFilter = page.getByRole("searchbox", { name: "Filter Text" })
            const searchButton = page.getByRole("button", { name: "Search" })
            const results = page.locator(".feed-items .post.clickable")
            const scroller = page.locator("div.page.column.inline.f-1")
            const scrollTop = () => scroller.evaluate(element => element.scrollTop)

            const firstResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search" && url.searchParams.get("text") === firstMarker
            })
            await textFilter.fill(firstMarker)
            await searchButton.click()
            const firstResponse = await firstResponsePromise
            expect(firstResponse.ok()).toBe(true)
            await expect(results).toHaveCount(6)
            const firstUrl = page.url()

            await scroller.hover()
            await page.mouse.wheel(0, 50)
            await expect.poll(scrollTop).toBeGreaterThan(0)

            const secondResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search" && url.searchParams.get("text") === secondMarker
            })
            await textFilter.fill(secondMarker)
            await searchButton.scrollIntoViewIfNeeded()
            const firstScroll = await scrollTop()
            expect(firstScroll).toBeGreaterThan(0)
            await searchButton.click()
            const secondResponse = await secondResponsePromise
            expect(secondResponse.ok()).toBe(true)
            await expect(results).toHaveCount(6)
            await expect(page.locator(".feed-items")).toContainText(secondMarker)
            await expect(page.locator(".feed-items")).not.toContainText(firstMarker)
            await expect.poll(scrollTop).toBe(0)

            await page.goBack()
            await expect(page).toHaveURL(firstUrl)
            await expect(results).toHaveCount(6)
            await expect(page.locator(".feed-items")).toContainText(firstMarker)
            await expect(page.locator(".feed-items")).not.toContainText(secondMarker)
            await expect.poll(scrollTop).toBe(firstScroll)
            expect(searchOffsets.get(firstMarker)).toEqual(["0"])
            expect(searchOffsets.get(secondMarker)).toEqual(["0"])
        }
        finally {
            for (const postId of postIds) {
                const response = await databaseQuery(accessToken, `DELETE post:${postId};`)
                if (!response.ok()) {
                    throw new Error(`Failed to delete query-scoped search post ${postId} (${response.status()}).`)
                }
            }
        }
    })
})

test.describe("feed controls", () => {
    test("shows the Links tab only when its feed is enabled", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        const uniqueId = uniqueTestId()
        const title = `Dedicated link feed ${uniqueId}`
        const accessToken = authenticatedSession.accessToken
        const userId = authenticatedSession.user.id
        let originalSettings: AppSettings | undefined
        let created = false

        const updateFeedEnabled = async (enabled: boolean) => {
            if (!originalSettings) throw new Error("App settings were not loaded")
            return page.request.post(apiUrl(`/api/admin/settings/${extractId(originalSettings.id)}/update`), {
                headers: { Authorization: accessToken },
                data: { ...originalSettings, feeds: { ...originalSettings.feeds, links: enabled } },
            })
        }

        try {
            const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), {
                headers: { Authorization: accessToken },
            })
            expect(settingsResponse.ok()).toBe(true)
            originalSettings = await settingsResponse.json() as AppSettings

            const createResponse = await databaseQuery(accessToken, `CREATE ONLY link:dedicatedFeed${uniqueId} SET user = ${userId}, title = ${JSON.stringify(title)}, url = "https://example.invalid/article", topics = [];`)
            expect(createResponse.ok()).toBe(true)
            created = true

            const disableResponse = await updateFeedEnabled(false)
            expect(disableResponse.ok()).toBe(true)
            await page.goto("/feed/home")
            await expect(page.getByRole("link", { name: /Links/ })).toHaveCount(0)

            const enableResponse = await updateFeedEnabled(true)
            expect(enableResponse.ok()).toBe(true)
            await page.reload()
            const linksTab = page.getByRole("link", { name: /Links/ })
            await expect(linksTab).toBeVisible()
            await linksTab.click()
            await expect(page).toHaveURL(/\/feed\/links$/)
            await expect(page.locator(".link-preview").filter({ hasText: title })).toBeVisible()
        }
        finally {
            try {
                if (created) {
                    const deleteResponse = await databaseQuery(accessToken, `DELETE link:dedicatedFeed${uniqueId};`)
                    expect(deleteResponse.ok()).toBe(true)
                }
            }
            finally {
                if (originalSettings) {
                    const restoreResponse = await updateFeedEnabled(originalSettings.feeds.links)
                    expect(restoreResponse.ok()).toBe(true)
                }
            }
        }
    })

    test("allows admins to disable saved feeds", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
        const accessToken = authenticatedSession.accessToken
        let originalSettings: AppSettings | undefined

        const updateSavedFeeds = async (enabled: boolean) => {
            if (!originalSettings) throw new Error("App settings were not loaded")
            return page.request.post(apiUrl(`/api/admin/settings/${extractId(originalSettings.id)}/update`), {
                headers: { Authorization: accessToken },
                data: {
                    ...originalSettings,
                    feeds: { ...originalSettings.feeds, saved: enabled },
                },
            })
        }

        try {
            const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), {
                headers: { Authorization: accessToken },
            })
            expect(settingsResponse.ok()).toBe(true)
            originalSettings = await settingsResponse.json() as AppSettings

            await page.goto("/admin/settings")
            await page.getByRole("button", { name: "feeds", exact: true }).click()
            const savedFeedsToggle = page.getByRole("checkbox", { name: "saved feeds", exact: true })
            await expect(savedFeedsToggle).toBeChecked()
            await page.locator("label.toggle").filter({ has: savedFeedsToggle }).click()
            await expect(savedFeedsToggle).not.toBeChecked()
            const updateResponsePromise = page.waitForResponse(response => {
                const url = new URL(response.url())
                return url.pathname.startsWith("/api/admin/settings/")
                    && url.pathname.endsWith("/update")
                    && response.request().method() === "POST"
            })
            await page.getByRole("button", { name: /Save/ }).click()
            const updateResponse = await updateResponsePromise
            expect(updateResponse.ok()).toBe(true)
            await expect(page.getByText("Settings saved successfully.", { exact: true })).toBeVisible()

            await page.goto("/feed/home")
            await expect(page.getByRole("button", { name: "Your Feeds", exact: true })).toHaveCount(0)
        }
        finally {
            if (originalSettings) {
                const restoreResponse = await updateSavedFeeds(originalSettings.feeds.saved)
                expect(restoreResponse.ok()).toBe(true)
                await page.goto("/feed/home")
                if (originalSettings.feeds.saved) {
                    await expect(page.getByRole("button", { name: "Your Feeds", exact: true })).toBeVisible()
                }
            }
        }
    })

    test("marks active home pins in the feed", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
        const title = `Home pin browser ${uniqueTestId()}`
        const accessToken = authenticatedSession.accessToken
        let postId: string | undefined
        let pinId: string | undefined

        try {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: { title, content: "An active home pin preview fixture.", topics: [], images: [] },
            })
            expect(postResponse.ok()).toBe(true)
            postId = extractId(await postResponse.text())

            const pinResponse = await page.request.post(apiUrl(`/api/post/${postId}/pin`), {
                headers: { Authorization: accessToken },
            })
            expect(pinResponse.ok()).toBe(true)
            const pinsResponse = await page.request.get(apiUrl("/api/admin/pin"), {
                headers: { Authorization: accessToken },
            })
            expect(pinsResponse.ok()).toBe(true)
            const pins = await pinsResponse.json() as Pin[]
            const pin = pins.find(pin => pin.item.id === `post:${postId}`)
            if (!pin) throw new Error("The new post pin was not listed for administration.")
            const id = extractId(pin.id)
            if (!id) throw new Error("The new post pin did not return a valid ID.")
            pinId = id

            await page.goto("/feed/home")
            await expect(page.locator(".post.pinned").filter({ hasText: title })).toHaveCount(0)

            const activateResponse = await page.request.post(apiUrl(`/api/admin/pin/${pinId}/update`), {
                headers: { Authorization: accessToken },
                data: { active: true },
            })
            expect(activateResponse.ok()).toBe(true)

            await page.reload()
            const pinnedPost = page.locator(".post.pinned").filter({ hasText: title })
            await expect(pinnedPost).toBeVisible()
            await expect(pinnedPost.locator('[title="Pinned"] .fa-thumbtack')).toBeVisible()
        }
        finally {
            if (pinId) {
                await page.request.post(apiUrl(`/api/admin/pin/${pinId}/delete`), {
                    headers: { Authorization: accessToken },
                })
            }
            if (postId) {
                await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                    headers: { Authorization: accessToken },
                })
            }
        }
    })

    test("appends the next dedicated-feed page and hides load more at the end", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
        const marker = uniqueTestId()
        const titles = [`Feed continuation ${marker} first`, `Feed continuation ${marker} second`]
        const accessToken = authenticatedSession.accessToken
        const postIds: string[] = []
        const requests: { pageSize: number, offset: number }[] = []

        try {
            for (const title of titles) {
                const response = await page.request.post(apiUrl("/api/post/add"), {
                    headers: { Authorization: accessToken },
                    data: { title, content: "A dedicated feed continuation fixture.", topics: [], images: [] },
                })
                expect(response.ok()).toBe(true)
                const postId = extractId(await response.text())
                if (!postId) throw new Error("The feed continuation post did not return an ID.")
                postIds.push(postId)
            }

            const listResponse = await page.request.get(apiUrl("/api/post?pageSize=50&sortBy=new"), {
                headers: { Authorization: accessToken },
            })
            expect(listResponse.ok()).toBe(true)
            const listPage = await listResponse.json() as Page<PostPreview>
            const firstPost = listPage.items.find(post => extractId(post.id) === postIds[0])
            const secondPost = listPage.items.find(post => extractId(post.id) === postIds[1])
            if (!firstPost || !secondPost) throw new Error("The feed continuation posts were missing from the first API page.")

            await page.goto("/feed/home")
            await page.route("**/api/post**", async (route) => {
                const url = new URL(route.request().url())
                if (url.pathname !== "/api/post") {
                    await route.continue()
                    return
                }

                const offset = Number(url.searchParams.get("offset") ?? 0)
                const pageSize = Number(url.searchParams.get("pageSize"))
                requests.push({ pageSize, offset })
                if (offset === 0) {
                    await route.fulfill({
                        json: { items: [firstPost], pageSize: 1, offset, more: true },
                    })
                }
                else if (offset === 1) {
                    await route.fulfill({
                        json: { items: [secondPost], pageSize: 1, offset, more: false },
                    })
                }
                else {
                    await route.continue()
                }
            })

            await page.getByRole("link", { name: /Posts/ }).click()
            await expect(page).toHaveURL(/\/feed\/posts$/)
            await expect(page.getByText(titles[0]!, { exact: true })).toBeVisible()
            await expect(page.locator("ul.feed-items > li")).toHaveCount(1)
            await page.getByRole("button", { name: "Load More" }).click()
            await expect(page.getByText(titles[1]!, { exact: true })).toBeVisible()
            await expect(page.locator("ul.feed-items > li")).toHaveCount(2)
            await expect(page.getByRole("button", { name: "Load More" })).toHaveCount(0)
            expect(requests).toEqual([{ pageSize: 20, offset: 0 }, { pageSize: 1, offset: 1 }])
        }
        finally {
            for (const postId of postIds) {
                const response = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                    headers: { Authorization: accessToken },
                })
                expect(response.ok()).toBe(true)
            }
        }
    })
})