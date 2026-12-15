import { createApiUrl, expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import type { Locator, Page } from "@playwright/test"
import type { Comment, Post, Thread } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

async function createPost(
    page: Page,
    token: string,
    content: string,
    options: { title?: string, baseURL: string },
): Promise<string> {
    const title = options.title ?? `Inline edit ${uniqueTestId()}`
    const response = await page.request.post(createApiUrl(options.baseURL, "/api/post/add"), {
        headers: { Authorization: token },
        data: { title, content, topics: [], images: [] },
    })
    expect(response.ok()).toBe(true)
    return await response.text()
}

async function createThread(page: Page, token: string, content: string, baseURL: string): Promise<string> {
    const response = await page.request.post(createApiUrl(baseURL, "/api/thread/add"), {
        headers: { Authorization: token },
        data: { content, topics: [], images: [] },
    })
    expect(response.ok()).toBe(true)
    return await response.text()
}

async function createComment(page: Page, token: string, postId: string, content: string, baseURL: string): Promise<string> {
    const post = `post:${postId}`
    const response = await page.request.post(createApiUrl(baseURL, "/api/comment/add"), {
        headers: { Authorization: token },
        data: { context: post, replyTo: post, content },
    })
    expect(response.ok()).toBe(true)
    return await response.text()
}

async function createCommentReply(page: Page, token: string, postId: string, replyTo: string, content: string, baseURL: string): Promise<string> {
    const response = await page.request.post(createApiUrl(baseURL, "/api/comment/add"), {
        headers: { Authorization: token },
        data: { context: `post:${postId}`, replyTo, content },
    })
    expect(response.ok()).toBe(true)
    return await response.text()
}

async function readPost(page: Page, id: string, baseURL: string): Promise<Pick<Post, "content" | "edited">> {
    const response = await page.request.get(createApiUrl(baseURL, `/api/post/${id}`))
    expect(response.ok()).toBe(true)
    const post = await response.json() as Post
    return { content: post.content, edited: post.edited }
}

async function readThread(page: Page, id: string, baseURL: string): Promise<Pick<Thread, "content" | "edited">> {
    const response = await page.request.get(createApiUrl(baseURL, `/api/thread/${id}`))
    expect(response.ok()).toBe(true)
    const thread = await response.json() as Thread
    return { content: thread.content, edited: thread.edited }
}

async function readComment(page: Page, postId: string, commentId: string, baseURL: string): Promise<Pick<Comment, "content" | "edited"> | undefined> {
    const response = await page.request.get(createApiUrl(baseURL, `/api/post/${postId}`))
    expect(response.ok()).toBe(true)
    const post = await response.json() as Post
    const comment = post.comments.find(item => extractId(item.id) === commentId)
    return comment && { content: comment.content, edited: comment.edited }
}

async function deleteRecord(page: Page, token: string, path: string, baseURL: string): Promise<void> {
    const response = await page.request.get(createApiUrl(baseURL, path), {
        headers: { Authorization: token },
        timeout: 5_000,
    })
    expect(response.ok()).toBe(true)
}

async function expectCollapseStylesCleared(element: Locator) {
    await expect.poll(() => element.evaluate((node) => {
        if (!(node instanceof HTMLElement)) throw new Error("The transitioned element is not an HTML element.")
        return {
            height: node.style.height,
            overflow: node.style.overflow,
            marginTop: node.style.marginTop,
            marginBottom: node.style.marginBottom,
            paddingTop: node.style.paddingTop,
            paddingBottom: node.style.paddingBottom,
            speed: node.style.getPropertyValue("--collapse-transition-speed"),
        }
    })).toEqual({
        height: "",
        overflow: "",
        marginTop: "",
        marginBottom: "",
        paddingTop: "",
        paddingBottom: "",
        speed: "",
    })
}

async function captureCollapseElement(element: Locator) {
    await element.evaluate((node) => {
        if (!(node instanceof HTMLElement)) throw new Error("The transitioned element is not an HTML element.")
        ;(window as Window & { collapseTransitionProbe?: HTMLElement }).collapseTransitionProbe = node
    })
}

async function waitForHeightTransition(
    container: Locator,
    targetSelector: string,
    start: { height: number, margin: number },
): Promise<{ height: number, targetHeight: number, margin: number, targetMargin: number }> {
    return await container.evaluate((root, options) => new Promise<{ height: number, targetHeight: number, margin: number, targetMargin: number }>((resolve, reject) => {
        let timeout = 0
        let animationFrame: number | undefined
        let settled = false
        let transitionDetails = "no matching height transitionrun event"

        function cleanup() {
            window.clearTimeout(timeout)
            if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame)
            root.removeEventListener("transitionrun", onTransitionRun)
        }

        function fail() {
            if (settled) return
            settled = true
            cleanup()
            reject(new Error(`The ${options.selector} height transition did not progress (${transitionDetails}).`))
        }

        function complete(result: { height: number, targetHeight: number, margin: number, targetMargin: number }) {
            if (settled) return
            settled = true
            cleanup()
            resolve(result)
        }

        function onTransitionRun(event: TransitionEvent) {
            if (
                event.propertyName !== "height"
                || !(event.target instanceof HTMLElement)
                || !event.target.matches(options.selector)
            ) return
            const panel = event.target
            const targetHeight = Number.parseFloat(panel.style.height)
            const inlineMargin = Number.parseFloat(panel.style.getPropertyValue("margin-top"))
            const targetMargin = Number.isFinite(inlineMargin)
                ? inlineMargin
                : Number.parseFloat(getComputedStyle(panel).marginTop)
            transitionDetails = `target height=${targetHeight}, target margin=${targetMargin}`
            const sample = () => {
                const style = getComputedStyle(panel)
                const renderedHeight = panel.getBoundingClientRect().height
                const verticalPadding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
                const verticalBorder = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth)
                const height = style.boxSizing === "border-box"
                    ? renderedHeight
                    : Math.max(0, renderedHeight - verticalPadding - verticalBorder)
                const margin = Number.parseFloat(getComputedStyle(panel).marginTop)
                transitionDetails = `height=${height}, target height=${targetHeight}, margin=${margin}, target margin=${targetMargin}`
                const heightInProgress = height > Math.min(options.start.height, targetHeight)
                    && height < Math.max(options.start.height, targetHeight)
                if (Number.isFinite(targetHeight) && Number.isFinite(targetMargin) && heightInProgress) {
                    complete({ height, targetHeight, margin, targetMargin })
                    return
                }
                if (!settled) animationFrame = window.requestAnimationFrame(sample)
            }
            animationFrame = window.requestAnimationFrame(sample)
        }
        timeout = window.setTimeout(fail, 5000)
        root.addEventListener("transitionrun", onTransitionRun)
    }), { selector: targetSelector, start })
}

async function getCapturedCollapseStyles(page: Page) {
    return await page.evaluate(() => {
        const node = (window as Window & { collapseTransitionProbe?: HTMLElement }).collapseTransitionProbe
        if (!node) throw new Error("The transitioned element was not captured.")
        return {
            height: node.style.height,
            overflow: node.style.overflow,
            marginTop: node.style.marginTop,
            marginBottom: node.style.marginBottom,
            paddingTop: node.style.paddingTop,
            paddingBottom: node.style.paddingBottom,
            speed: node.style.getPropertyValue("--collapse-transition-speed"),
        }
    })
}

async function withCleanup(runTest: () => Promise<void>, cleanups: Array<() => Promise<void>>): Promise<void> {
    let testError: unknown
    let hasTestError = false
    try {
        await runTest()
    }
    catch (error) {
        testError = error
        hasTestError = true
    }

    const cleanupErrors: unknown[] = []
    for (const cleanup of cleanups) {
        try {
            await cleanup()
        }
        catch (error) {
            cleanupErrors.push(error)
        }
    }

    if (cleanupErrors.length > 0) {
        const cleanupError = cleanupErrors.length === 1
            ? cleanupErrors[0]
            : new AggregateError(cleanupErrors, "Multiple inline-edit browser test cleanup actions failed.")
        if (!hasTestError) throw cleanupError
        console.error("Inline-edit browser test cleanup also failed.", cleanupError)
    }

    if (hasTestError) throw testError
}

type EditFlow = {
    page: Page
    editPath: string
    original: string
    content: Locator
    openEditor: () => Promise<Locator>
    cancel: () => Promise<void>
    save: () => Promise<void>
    readPersisted: () => Promise<Pick<Post, "content" | "edited"> | undefined>
}

async function verifyEditFlow(flow: EditFlow): Promise<void> {
    const cancelledDraft = `Cancelled ${flow.original}`
    const savedDraft = `Saved ${flow.original}`
    const routeMatcher = (url: string) => new URL(url).pathname === flow.editPath
    let saveRequests = 0
    const routeHandler = async (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
        saveRequests++
        if (saveRequests === 1) {
            await route.fulfill({
                status: 400,
                contentType: "application/json",
                body: JSON.stringify({ statusCode: 400, statusMessage: "Simulated save failure" }),
            })
            return
        }
        await route.continue()
    }

    await flow.page.route(routeMatcher, routeHandler)
    try {
        const editor = await flow.openEditor()
        await expect(editor).toHaveValue(flow.original)
        await editor.fill(cancelledDraft)
        await flow.cancel()
        expect(saveRequests).toBe(0)
        await expect(flow.content).toContainText(flow.original)

        const reopenedEditor = await flow.openEditor()
        await expect(reopenedEditor).toHaveValue(flow.original)
        await reopenedEditor.fill(savedDraft)

        const failedResponse = flow.page.waitForResponse(response =>
            new URL(response.url()).pathname === flow.editPath && response.status() === 400,
        )
        await flow.save()
        await failedResponse
        expect(saveRequests).toBe(1)
        await expect(reopenedEditor).toHaveValue(savedDraft)
        await expect.poll(flow.readPersisted).toEqual({ content: flow.original, edited: false })

        const savedResponse = flow.page.waitForResponse(response =>
            new URL(response.url()).pathname === flow.editPath && response.ok(),
        )
        await flow.save()
        await savedResponse
        expect(saveRequests).toBe(2)
        await expect.poll(flow.readPersisted).toEqual({ content: savedDraft, edited: true })
        await expect(flow.content).toContainText(savedDraft)
    }
    finally {
        await flow.page.unroute(routeMatcher, routeHandler)
    }
}

test.describe("content editing workflows", () => {
    test("keeps post edits in a local draft until save succeeds", async ({ page, exampleServer, baseURL }) => {
        test.setTimeout(30_000)
        const author = exampleServer.users.postAuthor
        const original = `Original post ${uniqueTestId()}`
        await seedBrowserSession(page, author)
        let postId: string | undefined

        await withCleanup(async () => {
            const post = await createPost(page, author.accessToken, original, { baseURL })
            postId = extractId(post)
            await page.goto(`/post/${postId}`)
            const postPage = page.locator(".post")

            await verifyEditFlow({
                page,
                editPath: `/api/post/${postId}/edit`,
                original,
                content: postPage.locator(".content"),
                openEditor: async () => {
                    await postPage.locator("button:has(.fa-ellipsis)").click()
                    await page.getByRole("dialog").getByRole("button", { name: /Edit/ }).click()
                    return postPage.locator("textarea")
                },
                cancel: async () => postPage.getByRole("button", { name: "Cancel" }).click(),
                save: async () => postPage.getByRole("button", { name: "Save" }).click(),
                readPersisted: () => readPost(page, postId!, baseURL),
            })
        }, [
            async () => {
                if (postId) await deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL)
            },
        ])
    })

    test("reports the correct state when archiving and restoring a post", async ({ authenticatedPage: page, exampleServer, baseURL }) => {
        test.setTimeout(30_000)
        const author = exampleServer.users.postAuthor
        let postId: string | undefined

        await withCleanup(async () => {
            const post = await createPost(page, author.accessToken, `Archive status ${uniqueTestId()}`, { baseURL })
            postId = extractId(post)
            await page.goto(`/post/${postId}`)
            const postPage = page.locator(".post")
            const readStatus = async () => {
                const response = await page.request.get(createApiUrl(baseURL, `/api/post/${postId}`))
                expect(response.ok()).toBe(true)
                return (await response.json() as Post).status
            }

            await postPage.locator("button:has(.fa-ellipsis)").click()
            await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click()
            await expect(page.getByText("This post has been archived.", { exact: true })).toBeVisible()
            await expect.poll(readStatus).toBe("archived")

            await postPage.locator("button:has(.fa-ellipsis)").click()
            await page.getByRole("dialog").getByRole("button", { name: "Unarchive" }).click()
            await expect(page.getByText("This post has been unarchived.", { exact: true })).toBeVisible()
            await expect.poll(readStatus).toBe("active")
        }, [
            async () => {
                if (postId) await deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL)
            },
        ])
    })

    test("keeps thread edits in a local draft until save succeeds", async ({ page, exampleServer, baseURL }) => {
        test.setTimeout(30_000)
        const author = exampleServer.users.threadAuthor
        const original = `Original thread ${uniqueTestId()}`
        await seedBrowserSession(page, author)
        let threadId: string | undefined

        await withCleanup(async () => {
            const thread = await createThread(page, author.accessToken, original, baseURL)
            threadId = extractId(thread)
            await page.goto(`/thread/${threadId}`)
            const threadPage = page.locator(".thread-detail")

            await verifyEditFlow({
                page,
                editPath: `/api/thread/${threadId}/edit`,
                original,
                content: threadPage.locator(".content"),
                openEditor: async () => {
                    await threadPage.locator("button:has(.fa-ellipsis)").click()
                    await page.getByRole("dialog").getByRole("button", { name: /Edit/ }).click()
                    return threadPage.locator("textarea")
                },
                cancel: async () => threadPage.getByRole("button", { name: "Cancel" }).click(),
                save: async () => threadPage.getByRole("button", { name: "Save" }).click(),
                readPersisted: () => readThread(page, threadId!, baseURL),
            })
        }, [
            async () => {
                if (threadId) await deleteRecord(page, author.accessToken, `/api/thread/${threadId}/delete`, baseURL)
            },
        ])
    })

    test("keeps comment edits in a local draft until save succeeds", async ({ page, exampleServer, baseURL }) => {
        test.setTimeout(30_000)
        const author = exampleServer.users.postAuthor
        const original = `Original comment ${uniqueTestId()}`
        await seedBrowserSession(page, author)
        let postId: string | undefined
        let commentId: string | undefined

        await withCleanup(async () => {
            const post = await createPost(page, author.accessToken, `Comment target ${uniqueTestId()}`, { baseURL })
            postId = extractId(post)
            const comment = await createComment(page, author.accessToken, postId, original, baseURL)
            commentId = extractId(comment)
            await page.goto(`/post/${postId}`)
            const commentItem = page.locator(`.comment[id="comment:${commentId}"]`)

            await verifyEditFlow({
                page,
                editPath: `/api/comment/${commentId}/edit`,
                original,
                content: commentItem,
                openEditor: async () => {
                    await commentItem.locator("button:has(.fa-ellipsis)").click()
                    await page.getByRole("dialog").getByRole("button", { name: /Edit/ }).click()
                    return commentItem.locator(".comment-edit").getByRole("textbox")
                },
                cancel: async () => commentItem.locator(".comment-edit").getByText("Cancel", { exact: true }).click(),
                save: async () => commentItem.locator(".comment-edit").getByText("Save", { exact: true }).click(),
                readPersisted: () => readComment(page, postId!, commentId!, baseURL),
            })
            const metadata = commentItem.locator(".content-metadata")
            await expect(metadata.locator('[title="Edited"]')).toBeVisible()
            await expect(metadata.locator('[title="Visits"], [title="Responses"]')).toHaveCount(0)
            await page.route(url => url.pathname === `/api/post/${postId}`, async route => {
                const response = await route.fetch()
                const body = await response.json() as Post
                await route.fulfill({
                    response,
                    json: {
                        ...body,
                        comments: body.comments.map(item => item.id === comment
                            ? { ...item, moderation: { locked: "item" } }
                            : item),
                    },
                })
            })
            await page.getByRole("button", { name: "Refresh comments", exact: true }).click()
            await expect(metadata.locator('[title="Direct replies locked"]')).toBeVisible()
            await expect(metadata.getByRole("button", { name: "Reply", exact: true })).toBeDisabled()
        }, [
            async () => {
                if (commentId) await deleteRecord(page, author.accessToken, `/api/comment/${commentId}/delete`, baseURL)
            },
            async () => {
                if (postId) await deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL)
            },
        ])
    })
})

test("animates keyed comment tree groups without remounting siblings", async ({ page, exampleServer, baseURL }) => {
    test.setTimeout(30_000)
    const author = exampleServer.users.postAuthor
    await seedBrowserSession(page, author)

    let postId: string | undefined
    try {
        const post = await createPost(page, author.accessToken, `Comment tree ${uniqueTestId()}`, { baseURL })
        postId = extractId(post)
        const survivorContent = `Stable comment ${uniqueTestId()}`
        const parentContent = `Reply parent ${uniqueTestId()}`
        const survivor = await createComment(page, author.accessToken, postId, survivorContent, baseURL)
        const parent = await createComment(page, author.accessToken, postId, parentContent, baseURL)

        await page.goto(`/post/${postId}`)
        const rootItems = page.locator(".comment-tree > .comment-tree-item")
        await expect(rootItems).toHaveCount(2)
        const survivorItem = rootItems.filter({ hasText: survivorContent })
        await survivorItem.evaluate((element) => {
            element.setAttribute("data-transition-survivor", "true")
        })

        const transitionOverride = await page.addStyleTag({
            content: `
                .collapse-height-enter-active { transition-duration: 5s !important; }
                .collapse-height-leave-active { transition-duration: 1ms !important; }
            `,
        })
        const interruptedContent = `Interrupted comment ${uniqueTestId()}`
        const interrupted = await createComment(page, author.accessToken, postId, interruptedContent, baseURL)
        const interruptedId = extractId(interrupted)
        const refreshButton = page.locator(".comments button.refresh")
        await expect(refreshButton).toHaveAccessibleName("Refresh comments")
        await refreshButton.click()

        const interruptedItem = rootItems.filter({ hasText: interruptedContent })
        await expect(interruptedItem).toBeVisible()
        await expect.poll(() => interruptedItem.evaluate(element =>
            element.classList.contains("collapse-height-enter-active"),
        )).toBe(true)
        await captureCollapseElement(interruptedItem)
        await deleteRecord(page, author.accessToken, `/api/comment/${interruptedId}/delete`, baseURL)
        await refreshButton.click()
        await expect(interruptedItem).toHaveCount(0)
        expect(await getCapturedCollapseStyles(page)).toEqual({
            height: "",
            overflow: "",
            marginTop: "",
            marginBottom: "",
            paddingTop: "",
            paddingBottom: "",
            speed: "",
        })
        await transitionOverride.evaluate(element => element.remove())
        await expect(rootItems).toHaveCount(2)
        await expect(page.locator('[data-transition-survivor="true"]')).toHaveCount(1)

        const replyContent = `Added reply ${uniqueTestId()}`
        const reply = await createCommentReply(page, author.accessToken, postId, parent, replyContent, baseURL)
        const replyId = extractId(reply)
        await refreshButton.click()

        const parentItem = rootItems.filter({ hasText: parentContent })
        const replyItem = parentItem.locator(".comment-tree-item").filter({ hasText: replyContent })
        await expect(replyItem).toBeVisible()
        await expectCollapseStylesCleared(replyItem)
        await captureCollapseElement(replyItem)
        await deleteRecord(page, author.accessToken, `/api/comment/${replyId}/delete`, baseURL)
        await refreshButton.click()
        await expect(replyItem).toHaveCount(0)
        expect(await getCapturedCollapseStyles(page)).toEqual({
            height: "",
            overflow: "",
            marginTop: "",
            marginBottom: "",
            paddingTop: "",
            paddingBottom: "",
            speed: "",
        })

        await captureCollapseElement(parentItem)
        await deleteRecord(page, author.accessToken, `/api/comment/${extractId(parent)}/delete`, baseURL)
        await refreshButton.click()
        await expect(parentItem).toHaveCount(0)
        expect(await getCapturedCollapseStyles(page)).toEqual({
            height: "",
            overflow: "",
            marginTop: "",
            marginBottom: "",
            paddingTop: "",
            paddingBottom: "",
            speed: "",
        })
        await expect(rootItems).toHaveCount(1)

        await captureCollapseElement(survivorItem)
        await deleteRecord(page, author.accessToken, `/api/comment/${extractId(survivor)}/delete`, baseURL)
        await refreshButton.click()
        await expect(survivorItem).toHaveCount(0)
        expect(await getCapturedCollapseStyles(page)).toEqual({
            height: "",
            overflow: "",
            marginTop: "",
            marginBottom: "",
            paddingTop: "",
            paddingBottom: "",
            speed: "",
        })
        await expect(rootItems).toHaveCount(0)

        const singleComposer = page.locator(".post-comment-composer")
        const postSection = page.locator(".post")
        const smallPanelStyle = await page.addStyleTag({
            content: `
                .post footer > div.column.g-2 { padding: 16px !important; margin: 8px 0 !important; }
                .post footer > div.column.g-2 > * { display: none !important; }
                .post footer > div.column.g-2::before { content: ""; display: block; height: 8px; }
                .collapse-height-enter-active,
                .collapse-height-leave-active {
                    transition-duration: 600ms !important;
                    transition-timing-function: linear !important;
                }
            `,
        })
        const enterTransition = waitForHeightTransition(postSection, ".post-comment-composer", { height: 0, margin: 0 })
        await postSection.locator("button.comment").click()
        await expect(singleComposer).toBeVisible()
        const enterHeight = await enterTransition
        expect(enterHeight.targetHeight).toBeGreaterThan(0)
        expect(enterHeight.height).toBeGreaterThan(0)
        expect(enterHeight.height).toBeLessThan(enterHeight.targetHeight)
        expect(enterHeight.targetMargin).toBeGreaterThan(0)
        expect(enterHeight.margin).toBeGreaterThanOrEqual(0)
        expect(enterHeight.margin).toBeLessThanOrEqual(enterHeight.targetMargin)
        await expectCollapseStylesCleared(singleComposer)

        await captureCollapseElement(singleComposer)
        const expanded = await singleComposer.evaluate(element => ({
            height: (() => {
                const style = getComputedStyle(element)
                const renderedHeight = element.getBoundingClientRect().height
                const verticalPadding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
                const verticalBorder = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth)
                return style.boxSizing === "border-box"
                    ? renderedHeight
                    : Math.max(0, renderedHeight - verticalPadding - verticalBorder)
            })(),
            margin: Number.parseFloat(getComputedStyle(element).marginTop),
        }))
        const leaveTransition = waitForHeightTransition(postSection, ".post-comment-composer", expanded)
        await postSection.locator("button.comment").click()
        const leaveHeight = await leaveTransition
        expect(leaveHeight.targetHeight).toBe(0)
        expect(leaveHeight.height).toBeGreaterThan(leaveHeight.targetHeight)
        expect(leaveHeight.height).toBeLessThan(expanded.height)
        expect(leaveHeight.targetMargin).toBe(0)
        expect(leaveHeight.margin).toBeGreaterThanOrEqual(leaveHeight.targetMargin)
        expect(leaveHeight.margin).toBeLessThanOrEqual(expanded.margin)
        await expect(singleComposer).toBeHidden()
        expect(await getCapturedCollapseStyles(page)).toEqual({
            height: "",
            overflow: "",
            marginTop: "",
            marginBottom: "",
            paddingTop: "",
            paddingBottom: "",
            speed: "",
        })
        await smallPanelStyle.evaluate(element => element.remove())
    }
    finally {
        if (postId) await deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL)
    }
})

test("collapses comment text while keeping its content header visible", async ({ page, exampleServer, baseURL, authenticatedSession, databaseQuery }) => {
    test.setTimeout(30_000)
    const author = exampleServer.users.postAuthor
    await seedBrowserSession(page, author)

    let postId: string | undefined
    let parentId: string | undefined
    let replyId: string | undefined
    try {
        const post = await createPost(page, author.accessToken, `Collapsible comment ${uniqueTestId()}`, { baseURL })
        postId = extractId(post)
        const parentContent = `Parent comment ${uniqueTestId()}`
        const parent = await createComment(page, author.accessToken, postId, parentContent, baseURL)
        parentId = extractId(parent)
        const replyContent = `Reply comment ${uniqueTestId()}`
        const reply = await createCommentReply(page, author.accessToken, postId, parent, replyContent, baseURL)
        replyId = extractId(reply)

        await page.goto(`/post/${postId}`)
        const parentItem = page.locator(".comment-tree > .comment-tree-item").filter({ hasText: parentContent })
        const parentArticle = parentItem.locator(":scope > div.f-1 > article.comment")
        const parentHeader = parentArticle.locator(":scope > .content-metadata")
        const parentPanel = parentArticle.locator(":scope > .comment-panel")
        const parentText = parentPanel.locator(":scope > .comment-body > .markdown")
        const parentToggle = parentItem.locator(":scope > button.indent-line")

        await expect(parentHeader).toBeVisible()
        await expect(parentText).toContainText(parentContent)
        await expect(parentItem).toHaveCSS("margin-bottom", "8px")
        const replyItem = parentPanel.locator(".comment-tree-item").filter({ hasText: replyContent })
        await expect(replyItem).toContainText(replyContent)
        await expect(parentToggle).toHaveAttribute("aria-label", "Collapse comment")
        await parentToggle.click()
        await expect(parentToggle).toHaveAttribute("aria-expanded", "false")
        await expect(parentItem).toHaveCSS("margin-bottom", "8px")
        await expect(parentHeader).toBeVisible()
        await expect(parentPanel).toBeHidden()
        await expect(replyItem).toBeHidden()
        const toggleBox = await parentToggle.boundingBox()
        const articleBox = await parentArticle.boundingBox()
        expect(toggleBox?.height).toBe(articleBox?.height)

        await parentToggle.click()
        await expect(parentText).toBeVisible()
        const replyArticle = replyItem.locator(":scope > div.f-1 > article.comment")
        const replyHeader = replyArticle.locator(":scope > .content-metadata")
        const replyPanel = replyArticle.locator(":scope > .comment-panel")
        const replyText = replyPanel.locator(":scope > .comment-body > .markdown")
        const replyToggle = replyItem.locator(":scope > button.indent-line")
        await expect(replyHeader).toBeVisible()
        await expect(replyToggle).toHaveAttribute("aria-label", "Collapse comment")

        await replyToggle.click()
        await expect(replyToggle).toHaveAttribute("aria-expanded", "false")
        await expect(replyHeader).toBeVisible()
        await expect(replyPanel).toBeHidden()
        await replyToggle.click()
        await expect(replyText).toBeVisible()
    }
    finally {
        const cleanup = [
            ...(replyId ? [`DELETE notification WHERE context = comment:${replyId};`, `DELETE comment:${replyId};`] : []),
            ...(parentId ? [`DELETE notification WHERE context = comment:${parentId};`, `DELETE comment:${parentId};`] : []),
            ...(postId ? [`DELETE notification WHERE context = post:${postId};`, `DELETE post:${postId};`] : []),
        ]
        if (cleanup.length > 0) {
            const response = await databaseQuery(authenticatedSession.accessToken, cleanup.join("\n"), { timeout: 5_000 })
            expect(response.ok()).toBe(true)
        }
    }
})

test("keeps post comments and thread replies within responsive bounds", async ({ page, exampleServer, baseURL }) => {
    test.setTimeout(30_000)
    const author = exampleServer.users.postAuthor
    const commentContent = `Responsive comment ${uniqueTestId()}`
    const widths = [390, 400, 768, 1280]
    await seedBrowserSession(page, author)

    let postId: string | undefined
    let commentId: string | undefined
    let threadId: string | undefined

    const expectPageToFit = async () => {
        const layout = await page.locator("main.page").evaluate(element => ({
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
        }))
        expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
    }

    const expectInViewport = async (element: Locator, width: number) => {
        const bounds = await element.evaluate(target => {
            const { left, right } = target.getBoundingClientRect()
            return { left, right }
        })
        expect(bounds.left).toBeGreaterThanOrEqual(-1)
        expect(bounds.right).toBeLessThanOrEqual(width + 1)
    }

    await withCleanup(async () => {
        const postTitle = `Responsive post ${uniqueTestId()}`
        const post = await createPost(page, author.accessToken, "Responsive post fixture content.", { title: postTitle, baseURL })
        postId = extractId(post)
        const comment = await createComment(page, author.accessToken, postId, commentContent, baseURL)
        commentId = extractId(comment)
        const thread = await createThread(page, author.accessToken, `Responsive thread ${uniqueTestId()}`, baseURL)
        threadId = extractId(thread)

        await page.goto(`/post/${postId}`)
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(postTitle)
        const commentItem = page.locator(".comment").filter({ hasText: commentContent })
        await expect(commentItem).toBeVisible()

        const comments = page.locator(".comments")
        const html = page.locator("html")
        const originalColorMode = await html.getAttribute("data-color-mode")
        const boxSurface = () => html.evaluate(root => {
            const probe = document.createElement("span")
            probe.style.backgroundColor = "var(--box-surface)"
            root.append(probe)
            const color = getComputedStyle(probe).backgroundColor
            probe.remove()
            return color
        })
        try {
            await html.evaluate(root => root.setAttribute("data-color-mode", "light"))
            await expect(comments).toHaveCSS("background-color", await boxSurface())
            await html.evaluate(root => root.setAttribute("data-color-mode", "dark"))
            await expect(comments).toHaveCSS("background-color", await boxSurface())
        }
        finally {
            await html.evaluate((root, mode) => {
                if (mode === null) root.removeAttribute("data-color-mode")
                else root.setAttribute("data-color-mode", mode)
            }, originalColorMode)
        }

        for (const width of widths) {
            await page.setViewportSize({ width, height: 900 })
            await expectPageToFit()
            const metadata = commentItem.locator(".content-metadata")
            await expectInViewport(metadata, width)
            if (width === 1280) {
                const commentBounds = await commentItem.boundingBox()
                const metadataBounds = await metadata.boundingBox()
                if (!commentBounds || !metadataBounds) throw new Error("Comment metadata layout bounds were unavailable.")
                expect(metadataBounds.width).toBeLessThan(commentBounds.width - 100)
            }
            const postComment = page.locator(".post button.comment")
            const postReply = page.locator(".post button.reply")
            await expect(postComment).toBeVisible()
            await expectInViewport(postComment, width)
            await expect(postReply).toBeVisible()
            await expectInViewport(postReply, width)
        }

        await page.setViewportSize({ width: 390, height: 900 })
        const commentReplyButton = commentItem.locator("button:has(.fa-reply)")
        await expect(commentReplyButton).toHaveAccessibleName("Reply")
        await expect(commentReplyButton).toBeVisible()
        await commentReplyButton.click()
        const commentComposer = commentItem.locator(".reply-composer")
        await expect(commentComposer).toBeVisible()
        for (const width of [390, 400]) {
            await page.setViewportSize({ width, height: 900 })
            await expectPageToFit()
            const submit = commentComposer.locator("button.success:has(.fa-solid)")
            await expect(submit).toHaveAccessibleName("Submit")
            await expectInViewport(submit, width)
        }
        const cancelComment = commentComposer.locator("button.danger:has(.fa-cancel)")
        await expect(cancelComment).toHaveAccessibleName("Cancel")
        await cancelComment.click()
        await expect(commentComposer).toBeHidden()

        await page.goto(`/thread/${threadId}`)
        const threadPanel = page.locator(".thread-detail")
        await expect(threadPanel).toBeVisible()
        const replyButton = threadPanel.locator("button:has(.fa-reply-all)")
        await expect(replyButton).toHaveAccessibleName("Reply")
        for (const width of widths) {
            await page.setViewportSize({ width, height: 900 })
            await expectPageToFit()
            await expect(replyButton).toBeVisible()
            await expectInViewport(replyButton, width)
        }

        await page.setViewportSize({ width: 390, height: 900 })
        await replyButton.click()
        const threadComposer = threadPanel.locator(".reply-composer")
        await expect(threadComposer).toBeVisible()
        for (const width of [390, 400]) {
            await page.setViewportSize({ width, height: 900 })
            await expectPageToFit()
            const submit = threadComposer.locator("button.success:has(.fa-solid)")
            await expect(submit).toHaveAccessibleName("Reply")
            await expectInViewport(submit, width)
        }
        const cancelThread = threadComposer.locator("button.danger:has(.fa-cancel)")
        await expect(cancelThread).toHaveAccessibleName("Cancel")
        await cancelThread.click()
        await expect(threadComposer).toBeHidden()
    }, [
        async () => {
            if (commentId) await deleteRecord(page, author.accessToken, `/api/comment/${commentId}/delete`, baseURL)
        },
        async () => {
            if (postId) await deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL)
        },
        async () => {
            if (threadId) await deleteRecord(page, author.accessToken, `/api/thread/${threadId}/delete`, baseURL)
        },
    ])
})
