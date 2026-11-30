import type { FeedPage, Topic } from "../../shared/types"
import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"

function topic(id: string): Topic {
    return {
        id: `topic:${id}`,
        time: "2026-01-01T00:00:00.000Z",
        score: 0,
        visits: 0,
        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        status: "active",
        posts: [],
        links: [],
        moderation: { maxPostInterval: 0, priorityReportThreshold: 5 },
        threads: [],
        galleries: [],
        followers: [],
        moderators: [],
        firstUsed: "2026-01-01T00:00:00.000Z",
    }
}

test("sorts and paginates Topics through the shared Feed", async ({ authenticatedPage: page }) => {
    const topics = Array.from({ length: 21 }, (_, index) => topic(`topicsFeedBrowser${Date.now()}${index}`))
    const requests: Array<{ sortBy: string | null, offset: number }> = []

    await page.route(url => url.pathname === "/api/feed/topics", async (route) => {
        const requestUrl = new URL(route.request().url())
        const offset = Number(requestUrl.searchParams.get("offset"))
        requests.push({ sortBy: requestUrl.searchParams.get("sortBy"), offset })
        const items = offset === 20 ? [topics[19]!, topics[20]!] : topics.slice(0, 20)
        const response: FeedPage<Topic> = {
            items,
            pageSize: 20,
            offset,
            more: offset === 0,
        }
        await route.fulfill({ json: response })
    })

    await page.goto("/feed/search")
    await page.locator("nav.tabstrip").getByRole("link", { name: "Topics" }).click()

    const feedItems = page.locator(".feed-items")
    await expect(page.locator('header.sorting button[title="Hot"]')).toHaveClass(/selected/)
    await expect(feedItems.locator(".feed-item")).toHaveCount(20)
    await expect.poll(() => requests).toEqual([{ sortBy: "hot", offset: 0 }])

    await page.locator('header.sorting button[title="New"]').click()
    await expect(page.locator('header.sorting button[title="New"]')).toHaveClass(/selected/)
    await expect.poll(() => requests).toEqual([
        { sortBy: "hot", offset: 0 },
        { sortBy: "new", offset: 0 },
    ])

    await page.getByRole("button", { name: "Load More" }).click()
    await expect.poll(() => requests).toHaveLength(3)
    await expect.poll(() => requests[2]).toEqual({ sortBy: "new", offset: 20 })
    await expect(feedItems.locator(".feed-item")).toHaveCount(21)
    await expect(feedItems.locator(".feed-item").filter({ hasText: extractId(topics[19]!.id)! })).toHaveCount(1)

    await page.locator('header.sorting button[title="Top"]').click()
    await expect(page.locator('header.sorting button[title="Top"]')).toHaveClass(/selected/)
    await expect.poll(() => requests).toHaveLength(4)
    await expect.poll(() => requests[3]).toEqual({ sortBy: "top", offset: 0 })
    await expect(feedItems.locator(".feed-item")).toHaveCount(20)
})

test("shows a retryable error when the Topics feed is unavailable", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/feed/topics", route => route.fulfill({
        status: 404,
        json: { statusCode: 404, statusMessage: "Not Found" },
    }))

    await page.goto("/feed/search")
    await page.locator("nav.tabstrip").getByRole("link", { name: "Topics" }).click()

    await expect(page.getByRole("alert")).toContainText("Unable to load this feed.")
    await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible()
})

test("moderator topic tools are named, keyboard-accessible links", async ({ authenticatedPage: page }) => {
    const moderatedTopic = topic(`moderatorLinks${Date.now()}`)
    const topicName = extractId(moderatedTopic.id)!
    await page.route(url => url.pathname === "/api/moderator/topics", route => route.fulfill({
        json: [moderatedTopic],
    }))

    await page.goto("/moderator/topics")

    const profileLink = page.getByRole("link", { name: `Topic profile: ${topicName}` })
    await expect(profileLink).toHaveAttribute("href", `/topic/${topicName}/tools/profile`)
    await profileLink.focus()
    await expect(profileLink).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`/topic/${topicName}/tools/profile$`))

    await page.goto("/moderator/topics")
    const reportsLink = page.getByRole("link", { name: `Topic reports: ${topicName}` })
    await expect(reportsLink).toHaveAttribute("href", `/topic/${topicName}/tools/reports`)
    await reportsLink.focus()
    await expect(reportsLink).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`/topic/${topicName}/tools/reports$`))
})

test("refreshes topic follower counts after following and unfollowing from the topics feed", async ({ authenticatedPage: page }) => {
    const topicId = `topicFollowCountBrowser${Date.now()}`
    let postId: string | undefined
    const accessToken = await page.evaluate(() => {
        const tokens = JSON.parse(localStorage.getItem("tokens") ?? "{}")
        return tokens.access as string
    })
    const apiUrl = (path: string) => new URL(path, page.url()).toString()

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: {
                title: `Topic follow count browser ${Date.now()}`,
                content: "Topic follow count refresh browser test.",
                topics: [`topic:${topicId}`],
                images: [],
            },
        })
        expect(postResponse.ok()).toBe(true)
        const post = await postResponse.json() as { id: string }
        postId = extractId(post.id)
        const userId = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") ?? "{}").id as string)
        const boostTopicResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: {
                query: `UPDATE topic:${topicId} SET visits = 1000000, votes.positive = [${userId}];`,
            },
        })
        expect(boostTopicResponse.ok()).toBe(true)

        await page.goto("/feed/topics", { timeout: 10_000 })
        const topicPreview = page.locator("main.box").filter({ hasText: topicId })
        const followerCount = topicPreview.locator(".tag.info").filter({ hasText: "followers" })
        await expect(topicPreview).toBeVisible()
        await expect(followerCount).toContainText("0 followers")

        await topicPreview.getByRole("button", { name: "Follow", exact: true }).click()
        await expect(topicPreview.getByRole("button", { name: "Unfollow", exact: true })).toBeVisible()
        await expect(followerCount).toContainText("1 followers")

        await topicPreview.getByRole("button", { name: "Unfollow", exact: true }).click()
        await expect(topicPreview.getByRole("button", { name: "Follow", exact: true })).toBeVisible()
        await expect(followerCount).toContainText("0 followers")
    }
    finally {
        await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: { query: `${postId ? `DELETE post:${postId};` : ""} DELETE topic:${topicId};` },
            timeout: 5_000,
        })
    }
})

test("admins can lock and unlock topics from the admin topics page", async ({ authenticatedPage: page }) => {
    const topicId = `topicLockBrowser${Date.now()}`
    let postId: string | undefined

    const accessToken = await page.evaluate(() => {
        const tokens = JSON.parse(localStorage.getItem("tokens") ?? "{}")
        return tokens.access as string
    })
    const apiUrl = (path: string) => new URL(path, page.url()).toString()

    try {
        await test.step("create the topic fixture", async () => {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title: `Topic lock browser ${Date.now()}`,
                    content: "Admin lock workflow browser test.",
                    topics: [`topic:${topicId}`],
                    images: [],
                },
            })
            expect(postResponse.ok()).toBe(true)
            const post = await postResponse.json() as { id: string }
            postId = extractId(post.id)
        })

        await test.step("lock the topic from the admin page", async () => {
            await page.goto("/admin/topics", { timeout: 10_000 })
            const topicRow = page.locator(".row.wrap.inline.g-1").filter({ hasText: topicId })
            await expect(page.getByRole("heading", { name: "Topics", exact: true })).toBeVisible({ timeout: 5_000 })
            await expect(topicRow).toBeVisible({ timeout: 5_000 })
            await expect(topicRow.locator(".tag.positive")).toBeVisible({ timeout: 5_000 })
            await expect(topicRow.locator(".tag.info[title]")).toBeVisible({ timeout: 5_000 })
            await topicRow.getByText("Active", { exact: true }).click({ timeout: 5_000 })
            await expect(topicRow.getByText("Locked", { exact: true })).toBeVisible({ timeout: 5_000 })
        })

        await test.step("show the locked state on the topic page", async () => {
            await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
            await expect(page.getByText("Locked", { exact: true })).toBeVisible({ timeout: 5_000 })
        })

        await test.step("unlock the topic from the admin page", async () => {
            await page.goto("/admin/topics", { timeout: 10_000 })
            const unlockedTopicRow = page.locator(".row.wrap.inline.g-1").filter({ hasText: topicId })
            await unlockedTopicRow.getByText("Locked", { exact: true }).click({ timeout: 5_000 })
            await expect(unlockedTopicRow.getByText("Active", { exact: true })).toBeVisible({ timeout: 5_000 })
        })
    }
    finally {
        await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: { query: `DELETE moderatorLog WHERE target = topic:${topicId};` },
            timeout: 5_000,
        })
        if (postId) {
            await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: accessToken },
                timeout: 5_000,
            })
        }
    }
})

test("admins can manage a topic moderator roster from the topic moderators page", async ({ authenticatedPage: page }) => {
    const suffix = Date.now().toString()
    const topicId = `topicModeratorBrowser${suffix}`
    const userId = `topicModBrowser${suffix}`
    const userName = `TopicBrowser${suffix}`
    const accessToken = await page.evaluate(() => {
        const tokens = JSON.parse(localStorage.getItem("tokens") ?? "{}")
        return tokens.access as string
    })
    const apiUrl = (path: string) => new URL(path, page.url()).toString()

    try {
        const createResponse = await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: {
                query: `
                    CREATE ONLY user:${userId} SET name = "${userName}", roles = ["moderator"];
                    CREATE ONLY topic:${topicId} SET moderators = [user:${userId}];
                `,
            },
        })
        expect(createResponse.ok()).toBe(true)

        await page.goto("/admin/topics", { timeout: 10_000 })
        const topicRow = page.locator(".row.wrap.inline.g-1").filter({ hasText: topicId })
        const profileLink = topicRow.locator(".tag:has(.fa-address-card)")
        await expect(profileLink).toBeVisible({ timeout: 5_000 })
        await profileLink.click()
        await expect(page).toHaveURL(new RegExp(`/topic/${topicId}/tools/profile$`))
        await expect(page.getByRole("heading", { name: topicId, exact: true })).toBeVisible({ timeout: 5_000 })

        await page.goto(`/topic/${topicId}/tools/moderators`, { timeout: 10_000 })
        await expect(page).toHaveURL(new RegExp(`/topic/${topicId}/tools/moderators$`))

        await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
        await expect(page.locator(".topic-tools > nav.tabstrip")).toHaveCount(0)
        const publicTools = page.locator("aside.sidebar")
        const profileButton = publicTools.locator("button").filter({ hasText: "Profile" })
        await expect(profileButton).toBeVisible()
        await page.setViewportSize({ width: 500, height: 800 })
        await expect(publicTools).toBeHidden()
        await page.setViewportSize({ width: 800, height: 800 })
        await expect(publicTools).toBeVisible()

        await page.goto(`/topic/${topicId}/tools`, { timeout: 10_000 })
        await expect(page).toHaveURL(new RegExp(`/topic/${topicId}/tools/profile$`))

        await page.goto(`/topic/${topicId}/tools/moderators`, { timeout: 10_000 })
        await expect(page.getByRole("heading", { name: "Moderators", exact: true })).toBeVisible({ timeout: 5_000 })
        await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible()

        const tabs = page.locator(".topic-tools nav.tabstrip a")
        await expect(tabs).toHaveCount(5)
        await expect(tabs).toHaveText(["Back", "Profile", "Moderators", "Pins", "Reports"])
        await expect(tabs.nth(0)).toHaveAttribute("href", `/topic/${topicId}`)
        await expect(tabs.nth(1)).toHaveAttribute("href", `/topic/${topicId}/tools/profile`)
        await expect(tabs.nth(2)).toHaveAttribute("href", `/topic/${topicId}/tools/moderators`)
        await expect(tabs.nth(3)).toHaveAttribute("href", `/topic/${topicId}/tools/pins`)
        await expect(tabs.nth(4)).toHaveAttribute("href", `/topic/${topicId}/tools/reports`)
        await expect(page.getByLabel("Add Moderator")).toHaveCount(0)

        const moderatorRow = page.locator(".moderator-row").filter({ hasText: userName })
        await expect(moderatorRow).toBeVisible({ timeout: 5_000 })
        await moderatorRow.getByRole("button", { name: "Remove", exact: true }).click()
        await expect(moderatorRow).toHaveCount(0, { timeout: 5_000 })
    }
    finally {
        await page.request.post(apiUrl("/api/developer/database/query"), {
            headers: { Authorization: accessToken },
            data: {
                query: `
                    DELETE moderatorLog WHERE target = topic:${topicId};
                    DELETE topic:${topicId};
                    DELETE user:${userId};
                `,
            },
            timeout: 5_000,
        })
    }
})

test("topic pins are created from Extra Options and managed from topic tools", async ({ authenticatedPage: page }) => {
    const topicId = `topicPinBrowser${Date.now()}`
    let postId: string | undefined
    page.setDefaultTimeout(5_000)
    page.setDefaultNavigationTimeout(10_000)
    const accessToken = await page.evaluate(() => {
        const tokens = JSON.parse(localStorage.getItem("tokens") ?? "{}")
        return tokens.access as string
    })
    const apiUrl = (path: string) => new URL(path, page.url()).toString()

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: {
                title: `Topic pin browser ${Date.now()}`,
                content: "A disposable topic pin workflow fixture.",
                topics: [`topic:${topicId}`],
                images: [],
            },
        })
        expect(postResponse.ok()).toBe(true)
        const post = await postResponse.json() as { id: string, title: string }
        postId = extractId(post.id)

        await page.goto(`/post/${postId}`, { timeout: 10_000 })
        const sessionUserName = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") ?? "{}").name as string)
        await expect(page.locator("nav").getByText(sessionUserName, { exact: true })).toBeVisible()
        await expect(page.locator("section.post h1")).toHaveText(post.title)
        await page.locator("section.post button.options").click()
        await expect(page.getByRole("heading", { name: "Options" })).toBeVisible()
        await expect(page.locator("main.window button").filter({ hasText: "Pin" })).toBeVisible()
        await page.locator("main.window button").filter({ hasText: "Pin" }).click()
        await page.locator("main.window button").filter({ hasText: topicId }).click()
        await expect(page.getByText("Content pinned to topic.", { exact: true })).toBeVisible()

        await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
        const featuredPost = page.locator(".post.pinned").filter({ hasText: post.title })
        await expect(featuredPost).toBeVisible()
        await expect(featuredPost.locator(".meta .fa-thumbtack")).toBeVisible()

        await page.goto(`/topic/${topicId}/tools/pins`, { timeout: 10_000 })
        const activeToggle = page.locator("label.toggle input[type='checkbox']")
        const toggleActive = async (checked: boolean) => {
            const pinsRefresh = page.waitForResponse(response =>
                response.request().method() === "GET"
                && new URL(response.url()).pathname === `/api/topic/${topicId}/pins/manage`,
            )
            await page.locator("label.toggle").click()
            expect((await pinsRefresh).ok()).toBe(true)
            await expect(activeToggle).toBeChecked({ checked })
        }
        await expect(activeToggle).toBeChecked()
        await toggleActive(false)
        await toggleActive(true)

        await page.getByText("Remove", { exact: true }).click()
        await expect(page.getByText("There are currently no pins.", { exact: true })).toBeVisible()

        await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
        await expect(page.getByRole("heading", { name: "Featured", exact: true })).toHaveCount(0)
    }
    finally {
        if (postId) {
            const pinsResponse = await page.request.get(apiUrl(`/api/topic/${topicId}/pins/manage`), {
                headers: { Authorization: accessToken },
                timeout: 5_000,
            })
            if (pinsResponse.ok()) {
                const pins = await pinsResponse.json() as { id: string }[]
                for (const pin of pins) {
                    await page.request.post(apiUrl(`/api/topic/${topicId}/pins/${extractId(pin.id)}/delete`), {
                        headers: { Authorization: accessToken },
                        timeout: 5_000,
                    })
                }
            }
            await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: accessToken },
                timeout: 5_000,
            })
        }
    }
})
