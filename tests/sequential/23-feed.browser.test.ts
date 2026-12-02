import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, FeedPage, Pin, Post } from "../../shared/types"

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

test("hides posts from a muted topic in the dedicated posts feed", async ({ authenticatedPage: page, exampleServer }) => {
    const uniqueId = Date.now().toString(36)
    const title = `Muted topic browser ${uniqueId}`
    const topic = `topic:mutedTopicBrowser${uniqueId}`
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const authorToken = exampleServer.users.postAuthor.accessToken
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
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
        postId = extractId((await createResponse.json() as { id: string }).id)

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
            const cleanupPostResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
                headers: { Authorization: accessToken },
                data: { query: `DELETE post:${postId};` },
            })
            expect(cleanupPostResponse.ok()).toBe(true)

            const cleanupTopicResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
                headers: { Authorization: accessToken },
                data: { query: `DELETE ${topic};` },
            })
            expect(cleanupTopicResponse.ok()).toBe(true)
        }
    }
})

test("renders a plain-text excerpt of the beginning of the post", async ({ authenticatedPage: page }) => {
    const uniqueId = Date.now().toString(36)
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
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
    let postId: string | undefined

    try {
        const response = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: { title, content, topics: [], images: [] },
        })
        expect(response.ok()).toBe(true)
        postId = extractId((await response.json() as { id: string }).id)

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

test("renders link previews in the home feed", async ({ authenticatedPage: page }) => {
    const uniqueId = Date.now().toString(36)
    const title = `Feed link browser ${uniqueId}`
    const description = `Feed metadata description ${uniqueId}`
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const userId = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") ?? "{}").id as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
    let created = false

    try {
        const createResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: {
                query: `CREATE ONLY link:feedBrowser${uniqueId} SET user = ${userId}, title = ${JSON.stringify(title)}, url = "https://example.invalid/article", preview = { title: "Feed publisher title", description: ${JSON.stringify(description)} }, topics = [];`,
            },
        })
        expect(createResponse.ok()).toBe(true)
        created = true

        await page.goto("/feed/home")
        const preview = page.locator("article.link-preview").filter({ hasText: title })
        await expect(preview).toBeVisible()
        await expect(preview.getByText(description, { exact: false })).toBeVisible()
    }
    finally {
        if (created) {
            const deleteResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
                headers: { Authorization: accessToken },
                data: { query: `DELETE link:feedBrowser${uniqueId};` },
            })
            expect(deleteResponse.ok()).toBe(true)
        }
    }
})

test("shows the Links tab only when its feed is enabled", async ({ authenticatedPage: page }) => {
    const uniqueId = Date.now().toString(36)
    const title = `Dedicated link feed ${uniqueId}`
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const userId = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") ?? "{}").id as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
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

        const createResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: {
                query: `CREATE ONLY link:dedicatedFeed${uniqueId} SET user = ${userId}, title = ${JSON.stringify(title)}, url = "https://example.invalid/article", topics = [];`,
            },
        })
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
        await expect(page.locator("article.link-preview").filter({ hasText: title })).toBeVisible()
    }
    finally {
        try {
            if (created) {
                const deleteResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
                    headers: { Authorization: accessToken },
                    data: { query: `DELETE link:dedicatedFeed${uniqueId};` },
                })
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

test("allows admins to disable saved feeds", async ({ authenticatedPage: page }) => {
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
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

test("marks active home pins in the feed", async ({ authenticatedPage: page }) => {
    const title = `Home pin browser ${Date.now()}`
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
    let postId: string | undefined
    let pinId: string | undefined

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: { title, content: "An active home pin preview fixture.", topics: [], images: [] },
        })
        expect(postResponse.ok()).toBe(true)
        const post = await postResponse.json() as { id: string }
        postId = extractId(post.id)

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
        await expect(pinnedPost.locator(".meta .fa-thumbtack")).toBeVisible()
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

test("appends the next dedicated-feed page and hides load more at the end", async ({ authenticatedPage: page }) => {
    const marker = Date.now().toString(36)
    const titles = [`Feed continuation ${marker} first`, `Feed continuation ${marker} second`]
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
    const postIds: string[] = []
    const requests: { pageSize: number, offset: number }[] = []

    try {
        for (const title of titles) {
            const response = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: { title, content: "A dedicated feed continuation fixture.", topics: [], images: [] },
            })
            expect(response.ok()).toBe(true)
            const post = await response.json() as Post
            const postId = extractId(post.id)
            if (!postId) throw new Error("The feed continuation post did not return an ID.")
            postIds.push(postId)
        }

        const listResponse = await page.request.get(apiUrl("/api/post?pageSize=50&sortBy=new"), {
            headers: { Authorization: accessToken },
        })
        expect(listResponse.ok()).toBe(true)
        const listPage = await listResponse.json() as FeedPage<Post<string[]>>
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