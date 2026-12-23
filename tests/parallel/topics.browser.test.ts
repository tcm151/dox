import type { Page, Topic } from "../../shared/types"
import { expect, seedBrowserProfiles, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"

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

test.describe("topic workflows", () => {
    test("sorts and paginates Topics through the shared Feed", async ({ authenticatedPage: page }) => {
        const topics = Array.from({ length: 21 }, (_, index) => topic(`topicsFeedBrowser${uniqueTestId()}${index}`))
        const requests: Array<{ sortBy: string | null, offset: number }> = []

        await page.route(url => url.pathname === "/api/feed/topics", async (route) => {
            const requestUrl = new URL(route.request().url())
            const offset = Number(requestUrl.searchParams.get("offset"))
            requests.push({ sortBy: requestUrl.searchParams.get("sortBy"), offset })
            const items = offset === 20 ? [topics[19]!, topics[20]!] : topics.slice(0, 20)
            const response: Page<Topic> = {
                items,
                pageSize: 20,
                offset,
                more: offset === 0,
            }
            await route.fulfill({ json: response })
        })

        await page.goto("/feed/search")
        await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Topics" }).click()

        const feedItems = page.locator("ul.feed-items")
        await expect(page.locator('header.sorting button[title="Hot"]')).toHaveClass(/selected/)
        await expect(feedItems.locator(":scope > li")).toHaveCount(20)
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
        await expect(feedItems.locator(":scope > li")).toHaveCount(21)
        await expect(feedItems.locator(":scope > li").filter({ hasText: extractId(topics[19]!.id)! })).toHaveCount(1)

        await page.locator('header.sorting button[title="Top"]').click()
        await expect(page.locator('header.sorting button[title="Top"]')).toHaveClass(/selected/)
        await expect.poll(() => requests).toHaveLength(4)
        await expect.poll(() => requests[3]).toEqual({ sortBy: "top", offset: 0 })
        await expect(feedItems.locator(":scope > li")).toHaveCount(20)
    })

    test("shows a retryable error when the Topics feed is unavailable", async ({ authenticatedPage: page }) => {
        await page.route(url => url.pathname === "/api/feed/topics", route => route.fulfill({
            status: 404,
            json: { statusCode: 404, statusMessage: "Not Found" },
        }))

        await page.goto("/feed/search")
        await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Topics" }).click()

        const alert = page.locator(".feed-items").getByRole("alert")
        await expect(alert.getByRole("button", { name: "Retry", exact: true })).toBeVisible()
    })

    test("moderator topic tools are named, keyboard-accessible links", async ({ authenticatedPage: page }) => {
        const moderatedTopic = topic(`moderatorLinks${uniqueTestId()}`)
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

    test("reloads topic tools once under the switched account and closes the editor if access is denied", async ({ authenticatedPage: page, authenticatedSession, exampleData, exampleServer }) => {
        const other = exampleServer.users.sampleUser04
        const topicName = extractId(exampleData.topics[0])
        if (!other || !topicName) throw new Error("Missing alternate account or topic fixture.")
        await seedBrowserProfiles(page, [authenticatedSession, other])

        const moderatedTopic = topic(topicName)
        const profilePath = `/api/topic/${topicName}/profile`
        const requests: (string | undefined)[] = []
        await page.route("**/api/moderator/topics", route => route.fulfill({ json: [moderatedTopic] }))
        await page.route(url => url.pathname === profilePath, route => {
            const token = route.request().headers()["authorization"]
            requests.push(token)
            if (token === authenticatedSession.accessToken) return route.fulfill({ json: moderatedTopic })
            return route.fulfill({ status: 403, json: { statusCode: 403, statusMessage: "Forbidden" } })
        })

        await page.goto("/moderator/topics")
        await page.getByRole("link", { name: `Topic profile: ${topicName}` }).click()
        await expect(page.getByRole("heading", { name: topicName, exact: true })).toBeVisible()
        await expect(page.getByRole("button", { name: "Upload Photo" })).toBeVisible()

        await page.locator("nav").getByRole("link", { name: /My Profile/ }).click({ button: "right" })
        await page.getByRole("dialog", { name: "Profiles" }).getByRole("button", { name: other.user.name, exact: true }).click()
        await expect(page).toHaveURL(url => url.pathname === `/topic/${topicName}`)
        await expect(page.getByRole("button", { name: "Upload Photo" })).toBeHidden()
        expect(requests).toEqual([authenticatedSession.accessToken, other.accessToken])
    })

    test("refreshes topic follower counts after following and unfollowing from the topics feed", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        const topicId = `topicFollowCountBrowser${uniqueTestId()}`
        let postId: string | undefined
        const accessToken = authenticatedSession.accessToken
        const userId = authenticatedSession.user.id
        try {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title: `Topic follow count browser ${uniqueTestId()}`,
                    content: "Topic follow count refresh browser test.",
                    topics: [`topic:${topicId}`],
                    images: [],
                },
            })
            expect(postResponse.ok()).toBe(true)
            postId = extractId(await postResponse.text())
            const boostTopicResponse = await databaseQuery(accessToken, `UPDATE topic:${topicId} SET visits = 1000000, votes.positive = [${userId}];`)
            expect(boostTopicResponse.ok()).toBe(true)

            await page.goto("/feed/topics", { timeout: 10_000 })
            const topicPreview = page.locator("article.box").filter({ hasText: topicId })
            const followerCount = topicPreview.locator(".tag").filter({ hasText: "followers" })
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
            await databaseQuery(accessToken, `${postId ? `DELETE post:${postId};` : ""} DELETE topic:${topicId};`, { timeout: 5_000 })
        }
    })

    test("admins can lock and unlock topics from the admin topics page", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        const topicId = `topicLockBrowser${uniqueTestId()}`
        let postId: string | undefined

        const accessToken = authenticatedSession.accessToken
        try {
            await test.step("create the topic fixture", async () => {
                const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                    headers: { Authorization: accessToken },
                    data: {
                        title: `Topic lock browser ${uniqueTestId()}`,
                        content: "Admin lock workflow browser test.",
                        topics: [`topic:${topicId}`],
                        images: [],
                    },
                })
                expect(postResponse.ok()).toBe(true)
                postId = extractId(await postResponse.text())
            })

            await test.step("lock the topic from the admin page", async () => {
                await page.goto("/admin/topics", { timeout: 10_000 })
                const topicRow = page.getByRole("listitem").filter({ hasText: topicId })
                await expect(page.getByRole("heading", { name: "Topics", exact: true })).toBeVisible({ timeout: 5_000 })
                await expect(topicRow).toBeVisible({ timeout: 5_000 })
                await expect(topicRow.locator(".tag.positive")).toBeVisible({ timeout: 5_000 })
                await expect(topicRow.locator(".tag.link[title]")).toBeVisible({ timeout: 5_000 })
                await topicRow.getByText("Active", { exact: true }).click({ timeout: 5_000 })
                await expect(topicRow.getByText("Locked", { exact: true })).toBeVisible({ timeout: 5_000 })
            })

            await test.step("show the locked state on the topic page", async () => {
                await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
                await expect(page.getByText("Locked", { exact: true })).toBeVisible({ timeout: 5_000 })
            })

            await test.step("unlock the topic from the admin page", async () => {
                await page.goto("/admin/topics", { timeout: 10_000 })
                const unlockedTopicRow = page.getByRole("listitem").filter({ hasText: topicId })
                await unlockedTopicRow.getByText("Locked", { exact: true }).click({ timeout: 5_000 })
                await expect(unlockedTopicRow.getByText("Active", { exact: true })).toBeVisible({ timeout: 5_000 })
            })
        }
        finally {
            await databaseQuery(accessToken, `DELETE moderatorLog WHERE target = topic:${topicId};`, { timeout: 5_000 })
            if (postId) {
                await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                    headers: { Authorization: accessToken },
                    timeout: 5_000,
                })
            }
        }
    })

    test("admins can remove a topic moderator", async ({ authenticatedSession, authenticatedPage: page, databaseQuery }) => {
        const suffix = uniqueTestId()
        const topicId = `topicModeratorBrowser${suffix}`
        const userId = `topicModBrowser${suffix}`
        const userName = `TopicBrowser${suffix.slice(0, 20)}`
        const accessToken = authenticatedSession.accessToken
        let setupAttempted = false
        try {
            setupAttempted = true
            const createResponse = await databaseQuery(accessToken, `
                CREATE ONLY user:${userId} SET name = "${userName}", roles = ["moderator"];
                CREATE ONLY topic:${topicId} SET moderators = [user:${userId}];
            `)
            expect(createResponse.ok()).toBe(true)

            await page.goto(`/topic/${topicId}/tools/moderators`)
            const moderatorRow = page.locator(".moderator-row").filter({ hasText: userName })
            await expect(moderatorRow).toBeVisible()
            await moderatorRow.locator("button:has(.fa-trash-can)").click()
            await expect(moderatorRow).toHaveCount(0)
        }
        finally {
            if (setupAttempted) {
                const cleanup = await databaseQuery(accessToken, `
                    DELETE moderatorLog WHERE target = topic:${topicId};
                    DELETE topic:${topicId};
                    DELETE user:${userId};
                `)
                expect(cleanup.ok(), await cleanup.text()).toBe(true)
            }
        }
    })

    test("topic details are available on mobile and retain the desktop sidebar", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        const topicId = `topicDetailsBrowser${uniqueTestId()}`
        const relatedTopicId = `relatedTopicBrowser${uniqueTestId()}`
        const title = `Topic details browser ${uniqueTestId()}`
        const accessToken = authenticatedSession.accessToken
        let postId: string | undefined

        try {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title,
                    content: "Topic details responsive browser test.",
                    topics: [`topic:${topicId}`, `topic:${relatedTopicId}`],
                    images: [],
                },
            })
            expect(postResponse.ok()).toBe(true)
            postId = extractId(await postResponse.text())

            const setupResponse = await databaseQuery(accessToken, `
                UPDATE topic:${topicId} SET
                    status = "locked",
                    moderators = [${authenticatedSession.user.id}],
                    rules = "A topic-specific rule for mobile users.";
            `)
            expect(setupResponse.ok(), await setupResponse.text()).toBe(true)

            await page.setViewportSize({ width: 1024, height: 900 })
            await page.goto(`/topic/${topicId}`)

            const details = page.locator(".topic-details")
            const sidebarToggle = page.locator(".topic-sidebar-toggle")
            const rule = details.getByText("A topic-specific rule for mobile users.", { exact: true })
            await expect(details).toBeVisible()
            await expect(sidebarToggle).toBeHidden()
            await expect(details).toHaveCount(1)
            await expect(details.getByText("Locked", { exact: true })).toBeVisible()
            await expect(details.getByRole("heading", { name: "Moderators", exact: true })).toBeVisible()
            await expect(details.getByText(authenticatedSession.user.name, { exact: true })).toBeVisible()
            await expect(details.getByRole("heading", { name: "Related Topics", exact: true })).toBeVisible()
            await expect(details.getByText(relatedTopicId, { exact: true })).toBeVisible()
            await expect(details.getByRole("button", { name: "Profile" })).toBeVisible()
            await expect(rule).toBeVisible()

            await page.setViewportSize({ width: 390, height: 844 })
            await expect(details).toBeVisible()
            await expect(sidebarToggle).toBeVisible()
            await expect(sidebarToggle).toHaveAccessibleName("Collapse Sidebar")
            await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true")
            await expect(details.getByText("Locked", { exact: true })).toBeVisible()
            await expect(details.getByRole("button", { name: "Profile" })).toBeVisible()

            const layoutBox = await page.locator(".topic-layout").boundingBox()
            const previewBox = await page.locator(".topic-preview").boundingBox()
            const feedItemBox = await page.locator(".topic-feed .post").first().boundingBox()
            if (!layoutBox || !previewBox || !feedItemBox) throw new Error("Expected topic page content to have measurable bounds.")
            expect(Math.abs(previewBox.width - layoutBox.width)).toBeLessThan(1)
            expect(Math.abs(feedItemBox.width - layoutBox.width)).toBeLessThan(1)

            await sidebarToggle.focus()
            await page.keyboard.press("Enter")
            await expect(sidebarToggle).toHaveAccessibleName("Expand Sidebar")
            await expect(sidebarToggle).toHaveAttribute("aria-expanded", "false")
            await expect(details).toHaveClass(/collapse-height-leave-active/)
            await expect(details).toBeHidden()
            await expect(rule).toBeHidden()

            await page.setViewportSize({ width: 1024, height: 900 })
            await expect(details).toBeVisible()
            await expect(sidebarToggle).toBeHidden()
            await page.setViewportSize({ width: 390, height: 844 })
            await expect(details).toBeHidden()

            await sidebarToggle.click()
            await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true")
            await expect(details).toHaveClass(/collapse-height-enter-active/)
            await expect(details).toBeVisible()
            await expect(rule).toBeVisible()
        }
        finally {
            const cleanup = await databaseQuery(accessToken, `
                ${postId ? `DELETE post:${postId};` : ""}
                DELETE topic:${topicId};
                DELETE topic:${relatedTopicId};
            `)
            expect(cleanup.ok(), await cleanup.text()).toBe(true)
        }
    })

    test("topic pins are created from Extra Options and managed from topic tools", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
        const topicId = `topicPinBrowser${uniqueTestId()}`
        const title = `Topic pin browser ${uniqueTestId()}`
        let postId: string | undefined
        page.setDefaultTimeout(5_000)
        page.setDefaultNavigationTimeout(10_000)
        const accessToken = authenticatedSession.accessToken
        try {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title,
                    content: "A disposable topic pin workflow fixture.",
                    topics: [`topic:${topicId}`],
                    images: [],
                },
            })
            expect(postResponse.ok()).toBe(true)
            postId = extractId(await postResponse.text())

            await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
            await expect(page.getByRole("heading", { name: "Featured", exact: true })).toHaveCount(0)
            await expect(page.locator('[aria-controls="topic-pins-list"]')).toHaveCount(0)

            await page.goto(`/post/${postId}`, { timeout: 10_000 })
            const sessionUserName = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") ?? "{}").name as string)
            await expect(page.locator("nav").getByText(sessionUserName, { exact: true })).toBeVisible()
            await expect(page.getByRole("heading", { level: 1 })).toHaveText(title)
            await page.locator(".post button:has(.fa-ellipsis)").click()
            const options = page.getByRole("dialog")
            await expect(options).toBeVisible()
            await options.getByRole("button", { name: "Pin" }).click()
            await options.getByRole("button", { name: topicId }).click()
            await expect(page.locator(".hint.success")).toBeVisible()

            await page.goto(`/topic/${topicId}`, { timeout: 10_000 })
            const featuredPost = page.locator(".post.pinned").filter({ hasText: title })
            const featuredToggle = page.locator('[aria-controls="topic-pins-list"]')
            const featuredList = page.locator("#topic-pins-list")
            await expect(page.getByRole("heading", { name: "Featured", exact: true })).toBeVisible()
            await expect(featuredToggle).toHaveAttribute("aria-expanded", "true")
            await expect(featuredList).toBeVisible()
            await expect(featuredPost).toBeVisible()
            await featuredToggle.focus()
            await expect(featuredToggle).toBeFocused()
            await page.keyboard.press("Enter")
            await expect(featuredToggle).toHaveAttribute("aria-expanded", "false")
            await expect(featuredList).toBeHidden()
            await featuredToggle.click()
            await expect(featuredToggle).toHaveAttribute("aria-expanded", "true")
            await expect(featuredPost).toBeVisible()
            await expect(featuredPost.getByTitle("Pinned", { exact: true })).toBeVisible()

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
            await expect(page.locator("section.empty-state")).toBeVisible()
            await expect(activeToggle).toHaveCount(0)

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
})
