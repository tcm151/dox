import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import type { APIResponse, Locator, Page as BrowserPage } from "@playwright/test"
import type { Gallery, Page as ApiPage } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

const widths = [390, 400, 768, 1280]

async function runDatabaseQuery(databaseQuery: (accessToken: string, query: string) => Promise<APIResponse>, accessToken: string, query: string) {
    const response = await databaseQuery(accessToken, query)
    if (!response.ok()) {
        throw new Error(`Failed to prepare or clean up responsive fixtures (${response.status()}): ${await response.text()}`)
    }
}

async function expectPageToFit(page: BrowserPage) {
    const layout = await page.locator("main.page").evaluate(element => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
    }))
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
}

async function expectInViewport(element: Locator, width: number) {
    const bounds = await element.evaluate(target => {
        const { left, right } = target.getBoundingClientRect()
        return { left, right }
    })
    expect(bounds.left).toBeGreaterThanOrEqual(-1)
    expect(bounds.right).toBeLessThanOrEqual(width + 1)
}

async function expectCenteredInContainer(element: Locator) {
    const offset = await element.evaluate(target => {
        const container = target.parentElement
        if (!container) throw new Error("The bounded page has no tabbed content container.")
        const bounds = target.getBoundingClientRect()
        const containerBounds = container.getBoundingClientRect()
        return Math.abs(
            bounds.left + bounds.width / 2 - (containerBounds.left + containerBounds.width / 2),
        )
    })
    expect(offset).toBeLessThanOrEqual(1)
}

test.describe("responsive content layouts", () => {
    test("applies the configured palette to syntax-highlighted content", async ({ authenticatedPage: page }) => {
        await page.goto("/developer/schema")
        const keyword = page.locator(".codeblock code .hljs-keyword").first()
        await expect(keyword).toBeVisible()

        const keywordColor = await page.locator("html").evaluate(root => {
            const probe = document.createElement("span")
            probe.style.color = "var(--danger)"
            root.append(probe)
            const color = getComputedStyle(probe).color
            probe.remove()
            return color
        })
        await expect(keyword).toHaveCSS("color", keywordColor)
    })

    test("keeps Post, Link, and Gallery detail titles within responsive bounds", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        test.setTimeout(30_000)
        const accessToken = authenticatedSession.accessToken
        const userId = authenticatedSession.user.id
        const topicId = `topic:responsiveLink${uniqueTestId()}`
        const imageId = `responsiveGallery${uniqueTestId()}`
        const postTitle = "P".repeat(128)
        const linkTitle = "L".repeat(128)
        const galleryTitle = "G".repeat(128)
        let postId: string | undefined
        let linkId: string | undefined

        try {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title: postTitle,
                    content: "Responsive detail body.",
                    topics: [],
                    images: [],
                },
            })
            if (!postResponse.ok()) {
                throw new Error(`Failed to create a responsive Post fixture (${postResponse.status()}): ${await postResponse.text()}`)
            }
            const postIdValue = await postResponse.text()
            expect(postIdValue).toMatch(/^post:/)
            postId = extractId(postIdValue)

            await runDatabaseQuery(databaseQuery, accessToken, `CREATE ONLY ${topicId};`)
            const linkResponse = await page.request.post(apiUrl("/api/link/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title: linkTitle,
                    description: "A responsive link description with enough text to wrap across narrow screens.",
                    url: "http://127.0.0.1/responsive-link",
                    topics: [topicId],
                },
            })
            if (!linkResponse.ok()) {
                throw new Error(`Failed to create a responsive Link fixture (${linkResponse.status()}): ${await linkResponse.text()}`)
            }
            const linkIdValue = await linkResponse.text()
            expect(linkIdValue).toMatch(/^link:/)
            linkId = extractId(linkIdValue)

            await runDatabaseQuery(databaseQuery, accessToken, `CREATE ONLY media:${imageId} SET user = ${userId}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)
            const galleryPublishResponse = await page.request.post(apiUrl("/api/gallery/publish"), {
                headers: { Authorization: accessToken },
                data: {
                    images: [`media:${imageId}`],
                    title: galleryTitle,
                    description: "A responsive gallery description with enough text to wrap across narrow screens.",
                    topics: [],
                },
            })
            if (!galleryPublishResponse.ok()) {
                throw new Error(`Failed to publish a responsive Gallery fixture (${galleryPublishResponse.status()}): ${await galleryPublishResponse.text()}`)
            }
            const galleryIdValue = await galleryPublishResponse.text()
            expect(galleryIdValue).toMatch(/^gallery:/)

            const galleriesResponse = await page.request.get(apiUrl("/api/gallery?sortBy=new&pageSize=100"))
            expect(galleriesResponse.ok()).toBe(true)
            const galleries = await galleriesResponse.json() as ApiPage<Gallery>
            const gallery = galleries.items.find(item => item.images.some(image => image.id === `media:${imageId}`))
            if (!gallery) throw new Error("The responsive Gallery fixture was not returned by the feed.")
            expect(gallery.id).toBe(galleryIdValue)
            const galleryId = extractId(galleryIdValue)

            await page.goto(`/post/${postId}`)
            await expect(page.getByRole("heading", { level: 1 })).toHaveText(postTitle)
            const postComment = page.locator(".post button.comment")
            const postReply = page.locator(".post button.reply")
            for (const width of widths) {
                await page.setViewportSize({ width, height: 900 })
                await expectPageToFit(page)
                await expectInViewport(postComment, width)
                await expectInViewport(postReply, width)
            }

            const linkImageUrl = "https://example.invalid/responsive-link-image.svg"
            await runDatabaseQuery(databaseQuery, accessToken, `UPDATE link:${linkId} SET preview.imageUrl = "${linkImageUrl}";`)
            await page.route(linkImageUrl, route => route.fulfill({
                contentType: "image/svg+xml",
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"></svg>',
            }))

            await page.goto(`/link/${linkId}`)
            await expect(page.getByRole("heading", { level: 1 })).toHaveText(linkTitle)
            const linkComment = page.locator(".link-detail button.comment")
            const linkImage = page.locator(".link-detail .link-image")
            await expect(linkImage).toBeVisible()
            for (const width of widths) {
                await page.setViewportSize({ width, height: 900 })
                await expectPageToFit(page)
                await expectCenteredInContainer(linkImage)
                await expect(linkComment).toBeVisible()
                await expectInViewport(linkComment, width)
            }

            await page.goto(`/gallery/${galleryId}`)
            await expect(page.getByRole("heading", { level: 1 })).toHaveText(galleryTitle)
            const galleryComment = page.locator(".gallery button.comment")
            for (const width of widths) {
                await page.setViewportSize({ width, height: 900 })
                await expectPageToFit(page)
                await expect(galleryComment).toBeVisible()
                await expectInViewport(galleryComment, width)
            }

            await page.goto(`/image/${imageId}`)
            await expect(page.getByRole("img")).toHaveAttribute("src", new RegExp(imageId))
        }
        finally {
            await runDatabaseQuery(databaseQuery, accessToken, [
                ...(postId ? [`DELETE post:${postId};`] : []),
                ...(linkId ? [`DELETE link:${linkId};`] : []),
                `DELETE ${topicId};`,
                `DELETE gallery WHERE images CONTAINS media:${imageId};`,
                `DELETE media:${imageId};`,
                `DELETE mediaTrash:${imageId};`,
            ].join("\n"))
        }
    })

    test("uses secondary colors for the post reply-to aside", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
        test.setTimeout(30_000)
        const accessToken = authenticatedSession.accessToken
        let parentId: string | undefined
        let replyId: string | undefined

        const createPost = async (title: string, replyTo?: string): Promise<string> => {
            const response = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: {
                    title,
                    content: "Reply-to aside fixture.",
                    replyTo,
                    topics: [],
                    images: [],
                },
            })
            if (!response.ok()) {
                throw new Error(`Failed to create a reply-to Post fixture (${response.status()}): ${await response.text()}`)
            }
            return await response.text()
        }

        try {
            const parent = await createPost(`Reply parent ${uniqueTestId()}`)
            parentId = extractId(parent)
            const reply = await createPost(`Reply child ${uniqueTestId()}`, parent)
            replyId = extractId(reply)

            await page.goto(`/post/${replyId}`)
            const replyTo = page.locator("aside.reply-to")
            await expect(replyTo).toBeVisible()
            const expectedColors = await page.locator("html").evaluate(root => {
                const probe = document.createElement("span")
                probe.style.color = "var(--secondary)"
                probe.style.backgroundColor = "var(--light-2)"
                root.append(probe)
                const resting = getComputedStyle(probe)
                const colors = {
                    restingColor: resting.color,
                    restingBackground: resting.backgroundColor,
                }
                probe.style.color = "var(--secondary-contrast)"
                probe.style.backgroundColor = "var(--secondary)"
                const hover = getComputedStyle(probe)
                const hoverColors = {
                    hoverColor: hover.color,
                    hoverBackground: hover.backgroundColor,
                }
                probe.remove()
                return {
                    ...colors,
                    ...hoverColors,
                }
            })
            await expect(replyTo).toHaveCSS("color", expectedColors.restingColor)
            await expect(replyTo).toHaveCSS("background-color", expectedColors.restingBackground)

            await replyTo.hover()
            await expect(replyTo).toHaveCSS("color", expectedColors.hoverColor)
            await expect(replyTo).toHaveCSS("background-color", expectedColors.hoverBackground)
        }
        finally {
            if (replyId || parentId) {
                await runDatabaseQuery(databaseQuery, accessToken, [
                    ...(replyId ? [`DELETE post:${replyId};`] : []),
                    ...(parentId ? [`DELETE post:${parentId};`] : []),
                ].join("\n"))
            }
        }
    })

    test("centers bounded moderator and developer tab pages", async ({ authenticatedPage: page }) => {
        for (const route of ["/moderator/topics", "/developer/errors", "/developer/query"]) {
            await page.goto(route)
            const content = page.locator(".tabbed-content > .content-width")
            await expect(content).toBeVisible()
            await expectCenteredInContainer(content)
        }
    })

    test("keeps nested ThreadChain replies within responsive bounds", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        test.setTimeout(30_000)
        const accessToken = authenticatedSession.accessToken
        const threadAuthor = exampleServer.users.threadAuthor
        const rootContent = `Responsive chain root ${uniqueTestId()}`
        const replyContent = `Responsive chain reply ${uniqueTestId()}`
        const nestedContent = `Responsive nested reply ${uniqueTestId()}`
        const threadIds: string[] = []

        const createThread = async (path: string, body: { content: string, topics?: string[], images?: string[] }): Promise<string> => {
            const response = await page.request.post(apiUrl(path), {
                headers: { Authorization: threadAuthor.accessToken },
                data: body,
            })
            if (!response.ok()) {
                throw new Error(`Failed to create a responsive thread fixture (${response.status()}): ${await response.text()}`)
            }
            const threadId = await response.text()
            const id = extractId(threadId)
            threadIds.push(id)
            return id
        }

        try {
            const rootId = await createThread("/api/thread/add", { content: rootContent, topics: [], images: [] })
            const replyId = await createThread(`/api/thread/${rootId}/reply`, { content: replyContent })
            await createThread(`/api/thread/${replyId}/reply`, { content: nestedContent })

            await page.goto(`/thread/${rootId}`)
            await expect(page.locator(".thread-detail").getByText(rootContent, { exact: true })).toBeVisible()
            await expect(page.getByText(replyContent, { exact: true })).toBeVisible()
            await expect(page.getByText(nestedContent, { exact: true })).toBeVisible()
            const chain = page.locator(".thread-replies > .thread")
            const visits = chain.locator(".tag.secondary.inverted:has(.fa-chart-simple)")
            const replies = chain.locator(".tag.secondary.inverted:has(.fa-comment)")
            const expectedColors = await page.locator("html").evaluate(root => {
                const probe = document.createElement("span")
                probe.style.color = "var(--secondary)"
                probe.style.backgroundColor = "var(--light-2)"
                root.append(probe)
                const styles = getComputedStyle(probe)
                const colors = { color: styles.color, backgroundColor: styles.backgroundColor }
                probe.remove()
                return colors
            })
            await expect(visits).toHaveCount(2)
            await expect(replies).toHaveCount(2)
            for (const tag of [...await visits.all(), ...await replies.all()]) {
                await expect(tag).toHaveCSS("color", expectedColors.color)
                await expect(tag).toHaveCSS("background-color", expectedColors.backgroundColor)
            }
            const replyButtons = page.locator(".thread-replies > .thread button:has(.fa-reply)")
            await expect(replyButtons).toHaveCount(2)

            for (const width of widths) {
                await page.setViewportSize({ width, height: 900 })
                await expectPageToFit(page)
                for (const replyButton of await replyButtons.all()) {
                    await expectInViewport(replyButton, width)
                }
            }
        }
        finally {
            if (threadIds.length > 0) {
                await runDatabaseQuery(databaseQuery, accessToken, threadIds.slice().reverse().flatMap(id => [
                    `DELETE notification WHERE context = thread:${id};`,
                    `DELETE thread:${id};`,
                ]).join("\n"))
            }
        }
    })
})
