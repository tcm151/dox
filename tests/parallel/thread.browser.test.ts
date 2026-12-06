import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

const sampleThread = "A representative thread seeded for browser integration tests."

test("keeps reply metadata compact and opens reply details without interfering with actions", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 1200, height: 900 })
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
    const rowBounds = await replyRow.boundingBox()
    const metadataBounds = await replyRow.locator(".content-metadata").boundingBox()
    if (!rowBounds || !metadataBounds) throw new Error("Reply metadata layout bounds were unavailable.")
    expect(metadataBounds.width).toBeLessThan(rowBounds.width - 100)
    await expect(replyRow.locator('[title="Visits"]')).toHaveText("3")
    await expect(replyRow.locator('[title="Edited"]')).toBeVisible()
    const responses = replyRow.locator('[title="Responses"]')
    await expect(responses).toHaveText("1")
    await expect(responses).not.toHaveAttribute("href")
    const lockedRow = replies.locator("article").filter({ hasText: "Locked reply metadata fixture" })
    const chain = replies.locator(".thread")
    await page.mouse.move(0, 0)
    const replyBackground = await replyRow.evaluate(element => getComputedStyle(element).backgroundColor)
    const lockedBackground = await lockedRow.evaluate(element => getComputedStyle(element).backgroundColor)
    const chainBackground = await chain.evaluate(element => getComputedStyle(element).backgroundColor)
    await replyRow.hover()
    await expect(replyRow).toHaveCSS("background-color", replyBackground)
    await expect(lockedRow).toHaveCSS("background-color", lockedBackground)
    await expect(chain).toHaveCSS("background-color", chainBackground)
    await expect(chain).toHaveCSS("box-shadow", "none")
    await lockedRow.hover()
    await expect(lockedRow).toHaveCSS("background-color", lockedBackground)
    await expect(replyRow).toHaveCSS("background-color", replyBackground)
    await expect(chain).toHaveCSS("box-shadow", "none")
    await replyRow.getByRole("button", { name: "Reply", exact: true }).click()
    await expect(replyRow.locator(".reply-composer textarea")).toBeVisible()
    await replyRow.locator(".reply-composer textarea").fill("Preserved reply composer")
    await expect(replyRow.locator(".reply-composer textarea")).toHaveValue("Preserved reply composer")
    await expect(page).toHaveURL(/\/thread\/replymetadataroot$/)

    await expect(lockedRow.locator('[title="Thread replies locked"]')).toBeVisible()
    await expect(lockedRow.getByRole("button", { name: "Reply", exact: true })).toBeDisabled()
    await page.setViewportSize({ width: 390, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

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
    test(`tiles thread attachments and exposes overflow at ${width}px`, async ({ authenticatedPage: page }) => {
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
        items.push({
            ...baseThread,
            id: "thread:wideimage",
            content: "Wide image fixture",
            images: [{ id: "media:wide", url: "/images/wide-layout.svg", description: "Wide image fixture" }],
        })
        await page.route(url => url.pathname === "/api/thread", route => route.fulfill({
            json: { items, pageSize: 20, offset: 0, more: false },
        }))
        await page.route(url => url.pathname === "/images/wide-layout.svg", route => route.fulfill({
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#4a6" /></svg>',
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
            if (count === 1) {
                const image = tiles.first().locator("img")
                await image.evaluate(element => (element as HTMLImageElement).decode())
                const naturalWidth = await image.evaluate(element => (element as HTMLImageElement).naturalWidth)
                const tileBounds = await tiles.first().boundingBox()
                const imageBounds = await image.boundingBox()
                if (!tileBounds || !imageBounds) throw new Error("Single-image layout bounds were unavailable.")
                const tileContentWidth = tileBounds.width - 4
                expect(imageBounds.width).toBeGreaterThanOrEqual(Math.min(256, tileContentWidth) - 1)
                expect(imageBounds.width).toBeLessThanOrEqual(Math.min(tileContentWidth, Math.max(naturalWidth, 256)) + 1)
                expect(tileBounds.width).toBeGreaterThan(imageBounds.width)
                expect(tileBounds.height - imageBounds.height).toBeCloseTo(4, 1)
                expect(imageBounds.x + imageBounds.width / 2).toBeCloseTo(tileBounds.x + tileBounds.width / 2, 1)
                expect(imageBounds.y + imageBounds.height / 2).toBeCloseTo(tileBounds.y + tileBounds.height / 2, 1)
            }
            if (count > 1) {
                const first = await tiles.nth(0).boundingBox()
                const second = await tiles.nth(1).boundingBox()
                if (!first || !second) throw new Error("Tile bounds were unavailable.")
                expect(first.x).toBeLessThan(second.x)
                expect(Math.abs(first.width - second.width)).toBeLessThan(2)
                if (count >= 3) {
                    const third = await tiles.nth(2).boundingBox()
                    if (!third) throw new Error("Third tile bounds were unavailable.")
                    expect(third.y).toBeGreaterThan(second.y)
                    const rowGap = await preview.locator(".thread-images .tiles").evaluate(element =>
                        Number.parseFloat(getComputedStyle(element).rowGap),
                    )
                    expect(Math.abs(first.height - second.height - third.height - rowGap)).toBeLessThan(2)
                    if (count === 5) {
                        const fourth = await tiles.nth(3).boundingBox()
                        if (!fourth) throw new Error("Fourth tile bounds were unavailable.")
                        expect(fourth.x).toBeGreaterThan(third.x)
                        expect(Math.abs(fourth.y - third.y)).toBeLessThan(2)
                        expect(Math.abs(fourth.width - third.width)).toBeLessThan(2)
                        expect(Math.abs(fourth.height - third.height)).toBeLessThan(2)
                        await expect(tiles.nth(3)).toHaveText("+2")
                        await expect(tiles.nth(3).locator("img")).toHaveAttribute("alt", "Layout image 4")
                    }
                }
            }
        }

        const wideTile = page.locator(".thread").filter({ hasText: "Wide image fixture" }).locator(".tile")
        const wideImage = wideTile.locator("img")
        await wideImage.evaluate(element => (element as HTMLImageElement).decode())
        const wideTileBounds = await wideTile.boundingBox()
        const wideImageBounds = await wideImage.boundingBox()
        if (!wideTileBounds || !wideImageBounds) throw new Error("Wide-image layout bounds were unavailable.")
        expect(wideImageBounds.width).toBeCloseTo(wideTileBounds.width - 4, 1)
        expect(wideTileBounds.height - wideImageBounds.height).toBeCloseTo(4, 1)

        const cornerRadii = await page.locator(".thread-images .tile").first().evaluate((tile) => {
            const image = tile.querySelector("img")
            if (!image) throw new Error("Tile image was unavailable.")
            const tileStyle = getComputedStyle(tile)
            return {
                tileRadius: Number.parseFloat(tileStyle.borderTopLeftRadius),
                imageRadius: Number.parseFloat(getComputedStyle(image).borderTopLeftRadius),
                borderWidth: Number.parseFloat(tileStyle.borderTopWidth),
            }
        })
        expect(cornerRadii.tileRadius - cornerRadii.imageRadius).toBe(cornerRadii.borderWidth)

        const overflow = page.locator(".thread").filter({ hasText: "Layout fixture 5" })
        await expect(overflow.getByRole("button", { name: "View image 4 of 5" })).toHaveText("+2")

        // Opening the viewer from a preview must not navigate to the thread.
        await overflow.getByRole("button", { name: "View image 2 of 5" }).click()
        const viewer = page.getByRole("dialog", { name: "Thread image viewer" })
        await expect(viewer).toBeVisible()
        await expect(page).toHaveURL(/\/feed\/threads$/)
        await expect(viewer.locator(".counter")).toHaveText("2 / 5")
        await expect(viewer.locator(".caption")).toHaveText("Layout image 2")
        await expect(viewer.getByAltText("Layout image 2")).toBeVisible()
        await viewer.getByRole("button", { name: "Next image" }).click()
        await expect(viewer.locator(".counter")).toHaveText("3 / 5")
        await expect(viewer.locator(".caption")).toHaveText("Layout image 3")
        await viewer.getByRole("button", { name: "Previous image" }).click()
        await viewer.getByRole("button", { name: "Previous image" }).click()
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

        await overflow.getByRole("button", { name: "View image 4 of 5" }).click()
        await expect(viewer).toBeVisible()
        await expect(viewer.locator(".counter")).toHaveText("4 / 5")
        await expect(viewer.locator(".caption")).toHaveText("Layout image 4")
        await page.keyboard.press("Escape")
        await expect(viewer).toBeHidden()

        await overflow.getByRole("button", { name: "View image 2 of 5" }).click()
        await expect(viewer).toBeVisible()
        const viewerImage = viewer.locator("img.image")
        await viewerImage.evaluate(element => (element as HTMLImageElement).decode())
        await viewerImage.click()
        await expect(viewer).toBeVisible()

        const outsideImagePoint = await viewerImage.evaluate((element) => {
            const image = element as HTMLImageElement
            const bounds = image.getBoundingClientRect()
            const scale = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight)
            const width = image.naturalWidth * scale
            const height = image.naturalHeight * scale

            if (width < bounds.width) {
                return { x: bounds.left + (bounds.width - width) / 4, y: bounds.top + bounds.height / 2 }
            }
            if (height < bounds.height) {
                return { x: bounds.left + bounds.width / 2, y: bounds.top + (bounds.height - height) / 4 }
            }
            throw new Error("The viewer image has no surrounding area to test.")
        })
        await page.mouse.click(outsideImagePoint.x, outsideImagePoint.y)
        await expect(viewer).toBeHidden()
        await expect(page).toHaveURL(/\/feed\/threads$/)

        await overflow.getByText("Layout fixture 5", { exact: true }).click()
        await expect(page).toHaveURL(/\/thread\/layout5$/)
        const detail = page.locator(".thread-detail .thread-images")
        await expect(detail.locator("img")).toHaveCount(4)
        await detail.getByRole("button", { name: "View image 3 of 5" }).click()
        await expect(viewer.locator(".counter")).toHaveText("3 / 5")
        await viewer.getByRole("button", { name: "Next image" }).click()
        await viewer.getByRole("button", { name: "Next image" }).click()
        await expect(viewer.locator(".counter")).toHaveText("5 / 5")
        await expect(viewer.getByAltText("Layout image 5")).toBeVisible()
        await viewer.getByRole("button", { name: "Close image viewer" }).click()
        await expect(viewer).toBeHidden()
        await expect(page).toHaveURL(/\/thread\/layout5$/)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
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