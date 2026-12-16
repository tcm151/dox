import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

const sampleThread = "A representative thread seeded for browser integration tests."

test("opens reply details without interfering with actions", async ({ authenticatedPage: page }) => {
    const base = {
        user: { id: "user:replymetadata", name: "Reply Metadata", roles: [] },
        tags: [],
        topics: [],
        replies: [],
        images: [],
        ancestors: [],
        quotes: [],
        status: "active",
        edited: false,
        moderation: {},
        time: "2026-01-01T00:00:00.000Z",
        score: 0,
        visits: 3,
        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
    }
    const reply = {
        ...base,
        id: "thread:replymetadatachild",
        content: "Reply metadata fixture",
        edited: true,
        timeEdited: "2026-01-02T00:00:00.000Z",
        replies: ["thread:replymetadatagrandchild"],
    }
    const lockedReply = {
        ...base,
        id: "thread:replymetadatalocked",
        content: "Locked reply metadata fixture\n\n[Linked content](#linked-content)",
        moderation: { locked: "item" },
    }
    const root = {
        ...base,
        id: "thread:replymetadataroot",
        content: "Root metadata fixture",
        replies: [{ ...reply, chain: [lockedReply] }],
    }
    await page.route(url => /^\/api\/thread\/replymetadata\w+\/visit$/.test(url.pathname), route =>
        route.fulfill({ json: 1 }),
    )
    await page.route(url => url.pathname === "/api/thread/replymetadataroot", route =>
        route.fulfill({ json: root }),
    )
    await page.route(url => url.pathname === "/api/thread/replymetadatachild", route =>
        route.fulfill({ json: { ...reply, replies: [] } }),
    )
    await page.route(url => url.pathname === "/api/thread", route =>
        route.fulfill({ json: { items: [root], pageSize: 20, offset: 0, more: false } }),
    )

    await page.goto("/feed/threads")
    await page.locator(".thread").getByText(root.content, { exact: true }).click()
    await expect(page).toHaveURL(/\/thread\/replymetadataroot$/)
    const replies = page.locator(".thread-replies")
    const replyRow = replies.locator("article").filter({ has: page.getByText(reply.content, { exact: true }) })
    await expect(replyRow).toBeVisible()
    await expect(replyRow.locator('[title="Visits"]')).toHaveText("3")
    await expect(replyRow.locator('[title="Edited"]')).toBeVisible()
    const responses = replyRow.locator('[title="Responses"]')
    await expect(responses).toHaveText("1")
    await expect(responses).not.toHaveAttribute("href")
    const lockedRow = replies.locator("article").filter({ hasText: "Locked reply metadata fixture" })
    await replyRow.getByRole("button", { name: "Reply", exact: true }).click()
    await expect(replyRow.locator(".reply-composer textarea")).toBeVisible()
    await replyRow.locator(".reply-composer textarea").fill("Preserved reply composer")
    await expect(replyRow.locator(".reply-composer textarea")).toHaveValue("Preserved reply composer")
    await expect(page).toHaveURL(/\/thread\/replymetadataroot$/)

    await expect(lockedRow.locator('[title="Thread replies locked"]')).toBeVisible()
    await expect(lockedRow.getByRole("button", { name: "Reply", exact: true })).toBeDisabled()

    await lockedRow.getByRole("link", { name: "Linked content", exact: true }).click()
    await expect(page).toHaveURL(/\/thread\/replymetadataroot#linked-content$/)
    await expect(replyRow).toBeVisible()
    await replyRow.getByText(reply.content, { exact: true }).click()
    await expect(page).toHaveURL(/\/thread\/replymetadatachild$/)
    await expect(page.locator(".thread-detail").getByText(reply.content, { exact: true })).toBeVisible()

    await page.goBack()
    const replyLink = replyRow.getByRole("link", { name: "Open thread reply", exact: true })
    await replyLink.focus()
    await replyLink.press("Enter")
    await expect(page).toHaveURL(/\/thread\/replymetadatachild$/)
    await expect(page.locator(".thread-detail").getByText(reply.content, { exact: true })).toBeVisible()
})

for (const width of [390, 1200]) {
    test(`opens thread images and navigates the image viewer at ${width}px`, async ({ authenticatedPage: page }) => {
        await page.setViewportSize({ width, height: 900 })
        const images = Array.from({ length: 5 }, (_, index) => ({
            id: `media:layout${index}`,
            url: "/images/surrealdb-icon.png",
            description: `Layout image ${index + 1}`,
        }))
        const baseThread = {
            user: { id: "user:layout", name: "Layout Test", roles: [] },
            tags: [],
            topics: [],
            replies: [],
            status: "active",
            edited: false,
            moderation: {},
            time: "2026-01-01T00:00:00.000Z",
            score: 0,
            visits: 0,
            votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        }
        const items = [1, 2, 3, 5].map(count => ({
            ...baseThread,
            id: `thread:layout${count}`,
            content: `Layout fixture ${count}`,
            images: images.slice(0, count),
        }))
        await page.route(url => url.pathname === "/api/thread", route => route.fulfill({
            json: { items, pageSize: 20, offset: 0, more: false },
        }))
        await page.route(url => url.pathname === "/api/thread/layout5", route => route.fulfill({
            json: items[3],
        }))
        await page.route(url => url.pathname === "/api/thread/layout5/visit", route => route.fulfill({ json: 1 }))
        await page.goto("/feed/threads")

        for (const count of [1, 2, 3, 5]) {
            const preview = page.locator(".thread").filter({ hasText: `Layout fixture ${count}` })
            const tiles = preview.locator(".thread-images .tile")
            await expect(tiles).toHaveCount(Math.min(count, 4))
            await expect(tiles.first().locator("img")).toHaveAttribute("alt", "Layout image 1")
        }

        const overflow = page.locator(".thread").filter({ hasText: "Layout fixture 5" })

        await overflow.locator(".thread-images button.tile").nth(1).click()
        const viewer = page.locator(".image-viewer")
        await expect(viewer).toBeVisible()
        await expect(page).toHaveURL(/\/feed\/threads$/)
        await expect(viewer.locator(".counter")).toHaveText("2 / 5")
        await expect(viewer.locator(".caption")).toHaveText("Layout image 2")
        await expect(viewer.getByAltText("Layout image 2")).toBeVisible()
        await viewer.locator("button.next").click()
        await expect(viewer.locator(".counter")).toHaveText("3 / 5")
        await expect(viewer.locator(".caption")).toHaveText("Layout image 3")
        await viewer.locator("button.previous").click()
        await viewer.locator("button.previous").click()
        await expect(viewer.locator(".counter")).toHaveText("1 / 5")
        await expect(viewer.getByAltText("Layout image 1")).toBeVisible()
        await page.keyboard.press("ArrowLeft")
        await expect(viewer.locator(".counter")).toHaveText("5 / 5")
        await expect(viewer.locator(".caption")).toHaveText("Layout image 5")
        await page.keyboard.press("ArrowRight")
        await expect(viewer.locator(".counter")).toHaveText("1 / 5")
        await page.keyboard.press("ArrowRight")
        await expect(viewer.locator(".counter")).toHaveText("2 / 5")
        await expect(viewer.getByAltText("Layout image 2")).toBeVisible()
        await page.keyboard.press("Escape")
        await expect(viewer).toBeHidden()
        await expect(page).toHaveURL(/\/feed\/threads$/)

        await overflow.locator(".thread-images button.tile").nth(3).click()
        await expect(viewer).toBeVisible()
        await expect(viewer.locator(".counter")).toHaveText("4 / 5")
        await page.keyboard.press("Escape")
        await expect(viewer).toBeHidden()

        await overflow.locator(".thread-images button.tile").nth(1).click()
        await expect(viewer).toBeVisible()
        const viewerImage = viewer.locator("img.image")
        await viewerImage.click()
        await expect(viewer).toBeVisible()
        await viewer.locator("button.close").click()
        await expect(viewer).toBeHidden()
        await expect(page).toHaveURL(/\/feed\/threads$/)

        await overflow.getByText("Layout fixture 5", { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/layout5$/)
        const detail = page.locator(".thread-detail .thread-images")
        await expect(detail.locator("img")).toHaveCount(4)
        await detail.locator("button.tile").nth(2).click()
        await expect(viewer.locator(".counter")).toHaveText("3 / 5")
        await viewer.locator("button.next").click()
        await viewer.locator("button.next").click()
        await expect(viewer.locator(".counter")).toHaveText("5 / 5")
        await expect(viewer.getByAltText("Layout image 5")).toBeVisible()
        await viewer.locator("button.close").click()
        await expect(viewer).toBeHidden()
        await expect(page).toHaveURL(/\/thread\/layout5$/)
    })
}

test("opens the seeded thread from the thread feed", async ({ page }) => {
    await page.goto("/feed/threads")

    const threadPreview = page.locator(".thread").filter({ hasText: sampleThread })
    await expect(threadPreview).toBeVisible()
    await expect(threadPreview.locator('[title="Responses"]')).toContainText("0")
    await threadPreview.getByText(sampleThread, { exact: true }).click()

    await expect(page).toHaveURL(/\/thread\/[^/]+$/)
    await expect(page.locator(".thread-detail").getByText(sampleThread, { exact: true })).toBeVisible()
})

test.describe("thread quoting workflows", () => {
    test("opens quoted threads from previews and details without a separate View action", async ({ page }) => {
        const base = {
            user: { id: "user:quotenavigation", name: "Quote Navigation", roles: [] },
            tags: [],
            topics: [],
            replies: [],
            images: [],
            status: "active",
            edited: false,
            moderation: {},
            time: "2026-01-01T00:00:00.000Z",
            score: 0,
            visits: 0,
            votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        }
        const quoted = { ...base, id: "thread:quotednavigation", content: "Quoted navigation target" }
        const quoting = { ...base, id: "thread:quotingnavigation", content: "Quoting navigation fixture", quote: quoted }
        await page.route(url => /^\/api\/thread\/quot(?:ed|ing)navigation\/visit$/.test(url.pathname), route =>
            route.fulfill({ json: 1 }),
        )
        await page.route(url => url.pathname === "/api/thread/quotednavigation", route =>
            route.fulfill({ json: quoted }),
        )
        await page.route(url => url.pathname === "/api/thread/quotingnavigation", route =>
            route.fulfill({ json: quoting }),
        )
        await page.route(url => url.pathname === "/api/thread", route =>
            route.fulfill({ json: { items: [quoting], pageSize: 20, offset: 0, more: false } }),
        )

        await page.goto("/feed/threads")
        const preview = page.locator(".thread")
        const quotedPreview = preview.locator("aside[role='link']")
        await expect(quotedPreview).toBeVisible()
        await quotedPreview.getByText(quoted.content, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/quotednavigation$/)
        await expect(page.locator(".thread-detail").getByText(quoted.content, { exact: true })).toBeVisible()

        await page.goBack()
        await preview.getByText(quoting.content, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/quotingnavigation$/)
        const quote = page.getByRole("link", { name: "Open quoted thread", exact: true })
        await expect(quote.getByText("View", { exact: true })).toHaveCount(0)
        await quote.focus()
        await quote.press("Enter")
        await expect(page).toHaveURL(/\/thread\/quotednavigation$/)
        await expect(page.locator(".thread-detail").getByText(quoted.content, { exact: true })).toBeVisible()

        await page.goBack()
        await quote.getByText(quoted.content, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/quotednavigation$/)
        await expect(page.locator(".thread-detail").getByText(quoted.content, { exact: true })).toBeVisible()
    })

    test("opens the thread quote editor and submits its content, tags, and topics", async ({ authenticatedPage: page }) => {
        const quoteContent = `Editor quote ${uniqueTestId()}`
        let quoteBody: Record<string, unknown> | undefined
        await page.route(url => url.pathname === "/api/topic/available", route =>
            route.fulfill({ json: [{ id: "topic:general", score: 0 }] }),
        )

        await page.goto("/feed/threads")
        const threadPreview = page.locator(".thread").filter({ hasText: sampleThread })
        await expect(threadPreview).toBeVisible()
        await threadPreview.getByText(sampleThread, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/[^/]+$/)

        const targetId = new URL(page.url()).pathname.split("/").pop()
        if (!targetId) throw new Error("The quote target thread ID was unavailable.")

        await page.route(url => url.pathname === `/api/thread/${targetId}/quote`, async route => {
            quoteBody = route.request().postDataJSON() as Record<string, unknown>
            await route.fulfill({ json: "thread:quote-editor-result" })
        })
        await page.route(url => url.pathname === "/api/thread/quote-editor-result/visit", route =>
            route.fulfill({ json: 1 }),
        )
        await page.route(url => url.pathname === "/api/thread/quote-editor-result", route =>
            route.fulfill({
                json: {
                    id: "thread:quote-editor-result",
                    content: quoteContent,
                    user: { id: "user:quote-editor", name: "Quote Editor", roles: [] },
                    tags: [],
                    topics: ["topic:general"],
                    time: "2026-01-01T00:00:00.000Z",
                    score: 0,
                    visits: 0,
                    votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
                    status: "active",
                    edited: false,
                    moderation: {},
                    quotes: [],
                    replies: [],
                    images: [],
                    quote: {
                        id: `thread:${targetId}`,
                        content: sampleThread,
                        user: { id: "user:quote-target", name: "Quote Target", roles: [] },
                        tags: [],
                        topics: [],
                        time: "2026-01-01T00:00:00.000Z",
                        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
                        status: "active",
                        visits: 0,
                    },
                },
            }),
        )

        await page.locator(".thread-detail").getByRole("button", { name: "Quote" }).click()
        await expect(page).toHaveURL(new RegExp(`/editor/thread\\?quoteTo=${targetId}$`))
        await expect(page.locator(".quote-target").getByText(sampleThread, { exact: true })).toBeVisible()

        await page.locator("section.editor > header").getByRole("button", { name: "Spoiler" }).click()
        const topicInput = page.getByPlaceholder("press enter to add . . .")
        await topicInput.fill("general")
        await topicInput.press("Enter")
        await page.getByLabel("Content").fill(quoteContent)

        await page.getByRole("button", { name: "Submit" }).click()
        await expect(page).toHaveURL(/\/thread\/quote-editor-result$/)
        await expect(page.locator(".thread-detail").getByText(quoteContent, { exact: true })).toBeVisible()
        expect(quoteBody).toMatchObject({
            content: quoteContent,
            tags: ["spoiler"],
            topics: ["topic:general"],
        })
    })

})
test.describe("thread state and reply access", () => {
    test("shows quarantined thread state without hiding its content", async ({ page }) => {
        let intercepted = false
        await page.route(/\/api\/thread\/[^/]+$/, async (route) => {
            const response = await route.fetch()
            const body: unknown = await response.json()
            if (!body || typeof body !== "object" || Array.isArray(body)) {
                throw new Error("Thread API response was not an object.")
            }

            intercepted = true
            await route.fulfill({ response, json: { ...body, status: "quarantined" } })
        })

        await page.goto("/feed/threads")
        const threadPreview = page.locator(".thread").filter({ hasText: sampleThread })
        await expect(threadPreview).toBeVisible()
        await threadPreview.getByText(sampleThread, { exact: true }).click()

        await expect(page).toHaveURL(/\/thread\/[^/]+$/)
        const threadPage = page.locator(".thread-detail")
        await expect(threadPage.getByText("Removed", { exact: true })).toBeVisible()
        await expect(threadPage.getByText(sampleThread, { exact: true })).toBeVisible()
        expect(intercepted).toBe(true)
    })

    test("shows a sign-in hint when a guest tries to reply", async ({ page }) => {
        await page.goto("/feed/threads")

        const threadPreview = page.locator(".thread").filter({ hasText: sampleThread })
        await expect(threadPreview).toBeVisible()
        await threadPreview.getByText(sampleThread, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/[^/]+$/)
        const threadPage = page.locator(".thread-detail")
        await expect(threadPage.getByText(sampleThread, { exact: true })).toBeVisible()
        const replyButton = threadPage.locator("button:has(.fa-reply-all)")
        await expect(replyButton).toHaveAccessibleName("Reply")
        await expect(replyButton).toBeVisible()
        await replyButton.click()
        const composer = page.locator(".reply-composer")
        await composer.locator("textarea").fill("Guest reply attempt")
        const submit = composer.locator("button.success:has(.fa-solid)")
        await expect(submit).toHaveAccessibleName("Reply")
        await submit.click()

        await expect(page.locator(".hint.warning"))
            .toContainText("You must be logged in to interact with others.")
    })

})
test.describe("thread actions and permissions", () => {
    test("shows the edit action to the thread author", async ({ page, exampleServer }) => {
        const threadAuthor = exampleServer.users.threadAuthor
        await seedBrowserSession(page, threadAuthor)
        await page.goto("/feed/threads")

        const threadPreview = page.locator(".thread").filter({ hasText: sampleThread })
        await threadPreview.getByText(sampleThread, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/[^/]+$/)
        const optionsAction = page.locator(".thread-detail button:has(.fa-ellipsis)")
        await expect(optionsAction).toHaveAccessibleName("Options")
        await optionsAction.click()

        const optionsWindow = page.getByRole("dialog")
        await expect(optionsWindow.getByRole("button", { name: "Edit" })).toBeVisible()
    })

    test("hides thread tag actions from moderators without topic assignment", async ({ page, exampleServer }) => {
        const session = exampleServer.users.unassignedModerator
        await page.route(/\/api\/thread\/[^/]+$/, async (route) => {
            const response = await route.fetch()
            const thread = await response.json()
            await route.fulfill({ response, json: { ...thread, topics: ["topic:unassignedBrowserTest"] } })
        })
        await seedBrowserSession(page, session)
        await page.goto("/feed/threads")

        const threadPreview = page.locator(".thread").filter({ hasText: sampleThread })
        await threadPreview.getByText(sampleThread, { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/[^/]+$/)
        const optionsAction = page.locator(".thread-detail button:has(.fa-ellipsis)")
        await expect(optionsAction).toHaveAccessibleName("Options")
        await optionsAction.click()

        const optionsWindow = page.getByRole("dialog")
        await expect(optionsWindow.getByRole("button", { name: "Pin" })).toHaveCount(0)
        await expect(optionsWindow.getByRole("button", { name: "NSFW" })).toHaveCount(0)
    })

    test("opens the seeded thread options without changing it", async ({ authenticatedPage }) => {
        await authenticatedPage.goto("/feed/threads")

        const threadPreview = authenticatedPage.locator(".thread").filter({ hasText: sampleThread })
        await threadPreview.getByText(sampleThread, { exact: true }).click()
        await expect(authenticatedPage).toHaveURL(/\/thread\/[^/]+$/)
        const threadPage = authenticatedPage.locator(".thread-detail")
        await expect(threadPage.getByText(sampleThread, { exact: true })).toBeVisible()
        const optionsAction = threadPage.locator("button:has(.fa-ellipsis)")
        await expect(optionsAction).toHaveAccessibleName("Options")
        await optionsAction.click()

        const optionsWindow = authenticatedPage.getByRole("dialog")
        await expect(optionsWindow).toBeVisible()
        await expect(optionsWindow.getByRole("button", { name: /Pin/ })).toBeVisible()
        await expect(optionsWindow.getByRole("button", { name: "Lock" })).toBeVisible()
        await expect(optionsWindow.getByRole("button", { name: "Unlock" })).toHaveCount(0)
        await expect(optionsWindow.getByRole("button", { name: "Slow" })).toBeVisible()
        await expect(optionsWindow.getByRole("button", { name: "Delete" })).toBeVisible()
        await optionsWindow.locator("button.close").click()
        await expect(optionsWindow).toBeHidden()
    })
})