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
    previewEditor?: Locator
    openEditor: () => Promise<Locator>
    cancel: () => Promise<void>
    save: () => Promise<void>
    readPersisted: () => Promise<Pick<Post, "content" | "edited"> | undefined>
}

async function verifyEditFlow(flow: EditFlow): Promise<void> {
    const cancelledText = `Cancelled ${flow.original}`
    const cancelledDraft = flow.previewEditor ? `**${cancelledText}**` : cancelledText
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
        if (flow.previewEditor) {
            await flow.previewEditor.getByRole("button", { name: "Preview Markdown" }).press("Enter")
            await expect(flow.previewEditor.getByRole("region", { name: "Markdown Preview" }).locator("strong")).toHaveText(cancelledText)
            await expect(editor).toBeHidden()

            await flow.previewEditor.getByRole("button", { name: "Maximize", exact: true }).click()
            const fullscreen = flow.page.getByRole("dialog", { name: "Markdown Editor", exact: true })
            const source = fullscreen.getByRole("textbox", { name: "Markdown", exact: true })
            await expect(fullscreen).toBeVisible()
            await fullscreen.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)))
            const viewportOffset = await fullscreen.evaluate(element => {
                const bounds = element.getBoundingClientRect()
                const viewport = window.visualViewport
                return Math.max(
                    Math.abs(bounds.left - (viewport?.offsetLeft ?? 0)),
                    Math.abs(bounds.top - (viewport?.offsetTop ?? 0)),
                    Math.abs(bounds.width - (viewport?.width ?? window.innerWidth)),
                    Math.abs(bounds.height - (viewport?.height ?? window.innerHeight)),
                )
            })
            expect(viewportOffset).toBeLessThan(1)

            const getColumn = (locator: Locator) => locator.evaluate(element => {
                const { left, right, width } = element.getBoundingClientRect()
                const { paddingLeft, paddingRight } = getComputedStyle(element)
                const gutter = (width - element.clientWidth) / 2
                return {
                    left: left + gutter + Number.parseFloat(paddingLeft),
                    right: right - gutter - Number.parseFloat(paddingRight),
                    scrollEdge: right,
                }
            })
            const preview = fullscreen.getByRole("region", { name: "Markdown Preview" })
            const previewToggle = fullscreen.getByRole("button", { name: "Preview Markdown" })
            const restore = fullscreen.getByRole("button", { name: "Restore Editor" })
            const previewButton = await previewToggle.boundingBox()
            const restoreButton = await restore.boundingBox()
            if (!previewButton || !restoreButton) throw new Error("The editor view controls are not visible.")
            expect(Math.abs(previewButton.y - restoreButton.y)).toBeLessThan(1)
            expect(Math.abs(restoreButton.x - (previewButton.x + previewButton.width))).toBeLessThan(8)

            const previewColumn = await getColumn(preview)
            await previewToggle.press("Enter")
            await expect(preview).toBeHidden()
            await expect(source).toHaveValue(cancelledDraft)
            const sourceColumn = await getColumn(source)
            expect(Math.abs(sourceColumn.left - previewColumn.left)).toBeLessThan(1)
            expect(Math.abs(sourceColumn.right - previewColumn.right)).toBeLessThan(1)
            const dialogEdge = await fullscreen.evaluate(element => element.getBoundingClientRect().right)
            expect(Math.abs(sourceColumn.scrollEdge - dialogEdge)).toBeLessThan(1)
            expect(Math.abs(previewColumn.scrollEdge - dialogEdge)).toBeLessThan(1)
            expect(saveRequests).toBe(0)

            const longDraft = "## Project update\n\nA useful update.\n\n\n\n\n\n".repeat(70)
            const setProgress = (locator: Locator, fraction: number) => locator.evaluate((element, value) => {
                const range = element.scrollHeight - element.clientHeight
                if (range <= 0) throw new Error("The Markdown surface must be scrollable.")
                element.scrollTop = range * value
                return element.scrollTop / range
            }, fraction)
            const getProgress = (locator: Locator) => locator.evaluate(element =>
                element.scrollTop / (element.scrollHeight - element.clientHeight),
            )

            await source.fill(longDraft)
            const sourceProgress = await setProgress(source, 0.4)
            await previewToggle.click()
            await expect.poll(() => getProgress(preview)).toBeCloseTo(sourceProgress, 2)
            const previewProgress = await setProgress(preview, 0.7)
            await previewToggle.click()
            await expect.poll(() => getProgress(source)).toBeCloseTo(previewProgress, 2)
            await source.fill(cancelledDraft)

            await restore.click()
            await expect(fullscreen).toBeHidden()
            await expect(editor).toHaveValue(cancelledDraft)
        }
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
                previewEditor: postPage.locator(".markdown-editor"),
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

    test("reveals an off-screen match and preserves CRLF through replacement and formatting", async ({ page, exampleServer, baseURL }) => {
        await page.setViewportSize({ width: 900, height: 500 })
        const author = exampleServer.users.postAuthor
        await seedBrowserSession(page, author)
        const query = "needle"
        const draft = `${"Keep this line.\r\n".repeat(40)}Earlier ${query}\r\nFinal ${query} suffix`
        const postId = extractId(await createPost(page, author.accessToken, draft, { baseURL }))

        await withCleanup(async () => {
            await page.goto(`/post/${postId}`)
            const post = page.locator(".post")
            await post.locator("button:has(.fa-ellipsis)").click()
            await page.getByRole("dialog").getByRole("button", { name: /Edit/ }).click()

            const source = post.getByRole("textbox", { name: "Markdown", exact: true })
            const textareaDraft = draft.replace(/\r\n/g, "\n")
            const finalMatch = textareaDraft.lastIndexOf(query)
            await expect(source).toHaveValue(textareaDraft)
            const internalOverflow = await source.evaluate((element, offset) => {
                if (!(element instanceof HTMLTextAreaElement)) throw new Error("Missing inline textarea.")
                element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`
                element.setSelectionRange(offset, offset)
                return element.scrollHeight - element.clientHeight
            }, finalMatch)
            expect(internalOverflow).toBeLessThanOrEqual(1)

            await post.getByRole("button", { name: "Find and Replace", exact: true }).click()
            const panel = post.getByRole("region", { name: "Find and Replace" })
            const find = panel.getByRole("textbox", { name: "Find", exact: true })
            const lastLineInView = () => source.evaluate(element => {
                const page = element.closest("main.page")
                if (!page) throw new Error("Missing inline editor page.")
                const pageBounds = page.getBoundingClientRect()
                const style = getComputedStyle(element)
                const lineBottom = element.getBoundingClientRect().bottom
                    - Number.parseFloat(style.borderBottomWidth) - Number.parseFloat(style.paddingBottom)
                return lineBottom > pageBounds.top && lineBottom <= pageBounds.bottom + 1
            })

            expect(await lastLineInView()).toBe(false)
            await find.fill(query)
            await expect(panel.getByRole("status")).toHaveText("2 of 2 matches")
            await expect.poll(lastLineInView).toBe(true)
            await expect(find).toBeFocused()
            expect(await source.evaluate(element => [element.selectionStart, element.selectionEnd]))
                .toEqual([finalMatch, finalMatch + query.length])

            await panel.getByRole("textbox", { name: "Replace With" }).fill("updated")
            await panel.getByRole("button", { name: "Replace", exact: true }).click()
            await find.fill("updated")
            await expect(panel.getByRole("status")).toHaveText("1 of 1 match")
            await find.press("Escape")
            await expect(source).toBeFocused()
            await source.press("ControlOrMeta+b")
            await expect(source).toHaveValue(textareaDraft.replace("Final needle", "Final **updated**"))

            const [response] = await Promise.all([
                page.waitForResponse(response =>
                    response.request().method() === "POST" && new URL(response.url()).pathname === `/api/post/${postId}/edit`,
                    { timeout: 15_000 },
                ),
                post.getByRole("button", { name: "Save", exact: true }).click({ timeout: 10_000 }),
            ])
            expect(response.ok(), await response.text()).toBe(true)
            expect(await readPost(page, postId, baseURL)).toEqual({
                content: draft.replace("Final needle", "Final **updated**"),
                edited: true,
            })
        }, [
            () => deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL),
        ])
    })

    for (const { type, detailSelector } of [
        { type: "link", detailSelector: ".link-detail" },
        { type: "gallery", detailSelector: ".gallery-page .gallery" },
    ]) {
        test(`saves the ${type} description without changing its text`, async ({ authenticatedPage: page, authenticatedSession, apiUrl, databaseQuery }) => {
            const id = `editDescription${uniqueTestId()}`
            const { accessToken, user } = authenticatedSession
            const created = await databaseQuery(accessToken, type === "link"
                ? `CREATE ONLY link:${id} SET user = ${user.id}, title = "${id}", url = "https://example.invalid/article", description = "Original description", topics = [];`
                : `CREATE ONLY gallery:${id} SET user = ${user.id}, title = "${id}", description = "Original description", topics = [], images = [];`)
            expect(created.ok(), await created.text()).toBe(true)

            await withCleanup(async () => {
                await page.goto(`/${type}/${id}`)
                const detail = page.locator(detailSelector)
                await detail.getByRole("button", { name: "Options", exact: true }).click({ timeout: 10_000 })
                await page.getByRole("dialog", { name: "Options" }).getByRole("button", { name: "Edit", exact: true }).click({ timeout: 10_000 })
                const editor = detail.getByRole("textbox", { name: "Markdown", exact: true })
                const save = detail.getByRole("button", { name: "Save", exact: true })
                const path = `/api/${type}/${id}`
                const editPath = `${path}/edit`
                const description = type === "link" ? `${"\u{1F642}".repeat(127)}\nx` : "An updated gallery description."
                let editRequests = 0
                if (type === "link") {
                    page.on("request", request => {
                        if (request.method() === "POST" && new URL(request.url()).pathname === editPath) editRequests++
                    })
                    const overLimit = `${description}y`
                    await editor.evaluate((element, value) => {
                        if (!(element instanceof HTMLTextAreaElement)) throw new Error("Missing description textarea.")
                        element.value = value
                        element.dispatchEvent(new Event("input", { bubbles: true }))
                    }, overLimit)
                    await save.click({ timeout: 10_000 })
                    await expect(page.getByText("Description must be no more than 256 characters.", { exact: true })).toBeVisible()
                    await expect(editor).toHaveValue(overLimit)
                }

                await editor.fill(description)
                const [response] = await Promise.all([
                    page.waitForResponse(item =>
                        item.request().method() === "POST" && new URL(item.url()).pathname === editPath,
                        { timeout: 10_000 },
                    ),
                    save.click({ timeout: 10_000 }),
                ])
                expect(response.ok(), await response.text()).toBe(true)
                if (type === "link") expect(editRequests).toBe(1)
                const saved = await page.request.get(apiUrl(path))
                expect(saved.ok()).toBe(true)
                expect(await saved.json()).toMatchObject({ description })
            }, [
                async () => {
                    const deleted = await databaseQuery(accessToken, `DELETE ${type}:${id};`, { timeout: 5_000 })
                    expect(deleted.ok(), await deleted.text()).toBe(true)
                },
            ])
        })
    }

    test("reports the correct state when archiving and restoring a post", async ({ authenticatedPage: page, exampleServer, baseURL }) => {
        test.setTimeout(30_000)
        const author = exampleServer.users.postAuthor
        let postId: string | undefined

        await withCleanup(async () => {
            const post = await createPost(page, author.accessToken, `Archive status ${uniqueTestId()}`, { baseURL })
            postId = extractId(post)
            await page.goto(`/post/${postId}`)
            const postPage = page.locator(".post")
            const archived = postPage.getByTitle("Archived", { exact: true })
            const readStatus = async () => {
                const response = await page.request.get(createApiUrl(baseURL, `/api/post/${postId}`))
                expect(response.ok()).toBe(true)
                return (await response.json() as Post).status
            }

            await postPage.locator("button:has(.fa-ellipsis)").click()
            await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click()
            await expect(archived).toBeVisible()
            await expect.poll(readStatus).toBe("archived")

            await postPage.locator("button:has(.fa-ellipsis)").click()
            await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click()
            await expect(archived).toBeHidden()
            await expect.poll(readStatus).toBe("active")
        }, [
            async () => {
                if (postId) await deleteRecord(page, author.accessToken, `/api/post/${postId}/delete`, baseURL)
            },
        ])
    })

    test("keeps thread edit drafts and preserves the reply chain after saving", async ({ page, exampleServer, authenticatedSession, apiUrl, databaseQuery, baseURL }) => {
        test.setTimeout(30_000)
        const author = exampleServer.users.threadAuthor
        const original = `Original thread ${uniqueTestId()}`
        const replyContents = [`Direct reply: ${original}`, `Nested reply: ${original}`]
        const threadIds: string[] = []
        await seedBrowserSession(page, author)

        await withCleanup(async () => {
            const thread = await createThread(page, author.accessToken, original, baseURL)
            const threadId = extractId(thread)
            if (!threadId) throw new Error("The edit test thread did not return a valid ID.")
            threadIds.push(threadId)

            let parentId = threadId
            for (const content of replyContents) {
                const response = await page.request.post(apiUrl(`/api/thread/${parentId}/reply`), {
                    headers: { Authorization: author.accessToken },
                    data: { content, tags: [] },
                })
                expect(response.ok(), await response.text()).toBe(true)
                const replyId = extractId(await response.text())
                if (!replyId) throw new Error("The edit test reply did not return a valid ID.")
                threadIds.push(replyId)
                parentId = replyId
            }

            await page.goto(`/thread/${threadId}`)
            const threadPage = page.locator(".thread-detail")
            const replies = replyContents.map(content =>
                page.getByRole("link", { name: "Open thread reply", exact: true }).filter({ hasText: content }),
            )
            for (const reply of replies) await expect(reply).toBeVisible()

            const directReply = page.locator(".thread-reply").filter({
                has: page.getByRole("link", { name: "Open thread reply", exact: true }).filter({ hasText: replyContents[0] }),
            })
            await directReply.getByRole("button", { name: "Reply", exact: true }).click()
            const composer = directReply.locator(".reply-composer")
            const replyText = composer.getByRole("textbox", { name: "Markdown", exact: true })
            await replyText.fill("  ok  ")
            await composer.getByRole("button", { name: "Reply", exact: true }).click()
            await expect(page.locator(".hint.warning")).toContainText("Reply must be at least 4 characters after trimming.")
            await expect(replyText).toHaveValue("  ok  ")
            await composer.getByRole("button", { name: "Cancel", exact: true }).click()

            const clientErrors: string[] = []
            page.on("pageerror", error => clientErrors.push(error.message))
            page.on("console", message => {
                if (message.type() === "error" && /\b(?:trim|split)\b/.test(message.text())) clientErrors.push(message.text())
            })
            const editPath = `/api/thread/${threadId}/edit`
            let documentRequests = 0
            let editRequests = 0
            page.on("request", request => {
                if (request.resourceType() === "document") documentRequests++
                if (request.method() === "POST" && new URL(request.url()).pathname === editPath) editRequests++
            })

            const openEditor = async () => {
                await threadPage.locator("button:has(.fa-ellipsis)").click()
                await page.getByRole("dialog").getByRole("button", { name: /Edit/ }).click()
                return threadPage.locator("textarea")
            }
            const cancelEdit = threadPage.getByRole("button", { name: "Cancel", exact: true })
            const saveEdit = threadPage.getByRole("button", { name: "Save", exact: true })
            const editor = await openEditor()
            const overLimit = `${"x".repeat(256)}\n${"x".repeat(256)}`
            await editor.fill(overLimit)
            await saveEdit.click()
            await expect(page.getByText("Thread content must be no more than 512 characters.", { exact: true })).toBeVisible()
            await expect(editor).toHaveValue(overLimit)
            expect(editRequests).toBe(0)
            await cancelEdit.click()

            await verifyEditFlow({
                page,
                editPath,
                original,
                content: threadPage.locator(".content"),
                previewEditor: threadPage.locator(".markdown-editor"),
                openEditor,
                cancel: () => cancelEdit.click(),
                save: () => saveEdit.click(),
                readPersisted: () => readThread(page, threadId, baseURL),
            })
            for (const reply of replies) await expect(reply).toBeVisible()
            expect(clientErrors).toEqual([])
            expect(documentRequests).toBe(0)

            await page.reload()
            await expect(threadPage.locator(".content")).toHaveText(`Saved ${original}`)
            for (const reply of replies) await expect(reply).toBeVisible()
        }, [
            async () => {
                if (!threadIds.length) return
                const cleanup = threadIds.reverse().map(id => `DELETE thread:${id};`).join("\n")
                const response = await databaseQuery(authenticatedSession.accessToken, cleanup, { timeout: 5_000 })
                expect(response.ok(), await response.text()).toBe(true)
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
            await expect(metadata.locator(".fa-eraser")).toBeVisible()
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
            await page.getByRole("button", { name: "Refresh Comments", exact: true }).click()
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

test("refreshes comment trees without remounting surviving items", async ({ page, exampleServer, baseURL }) => {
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

        const interruptedContent = `Interrupted comment ${uniqueTestId()}`
        const interrupted = await createComment(page, author.accessToken, postId, interruptedContent, baseURL)
        const interruptedId = extractId(interrupted)
        const refreshButton = page.locator(".comments button.refresh")
        await refreshButton.click()

        const interruptedItem = rootItems.filter({ hasText: interruptedContent })
        await expect(interruptedItem).toBeVisible()
        await deleteRecord(page, author.accessToken, `/api/comment/${interruptedId}/delete`, baseURL)
        await refreshButton.click()
        await expect(interruptedItem).toHaveCount(0)
        await expect(rootItems).toHaveCount(2)
        await expect(page.locator('[data-transition-survivor="true"]')).toHaveCount(1)

        const replyContent = `Added reply ${uniqueTestId()}`
        const reply = await createCommentReply(page, author.accessToken, postId, parent, replyContent, baseURL)
        const replyId = extractId(reply)
        await refreshButton.click()

        const parentItem = rootItems.filter({ hasText: parentContent })
        const replyItem = parentItem.locator(".comment-tree-item").filter({ hasText: replyContent })
        await expect(replyItem).toBeVisible()
        await deleteRecord(page, author.accessToken, `/api/comment/${replyId}/delete`, baseURL)
        await refreshButton.click()
        await expect(replyItem).toHaveCount(0)

        await deleteRecord(page, author.accessToken, `/api/comment/${extractId(parent)}/delete`, baseURL)
        await refreshButton.click()
        await expect(parentItem).toHaveCount(0)
        await expect(rootItems).toHaveCount(1)

        await deleteRecord(page, author.accessToken, `/api/comment/${extractId(survivor)}/delete`, baseURL)
        await refreshButton.click()
        await expect(survivorItem).toHaveCount(0)
        await expect(rootItems).toHaveCount(0)

        const singleComposer = page.locator(".post-comment-composer")
        const postSection = page.locator(".post")
        await postSection.locator("button.comment").click()
        await expect(singleComposer).toBeVisible()
        await postSection.locator("button.comment").click()
        await expect(singleComposer).toBeHidden()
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
        const replyItem = parentPanel.locator(".comment-tree-item").filter({ hasText: replyContent })
        await expect(replyItem).toContainText(replyContent)
        await expect(parentToggle).toHaveAttribute("aria-label", "Collapse Comment")
        await parentToggle.click()
        await expect(parentToggle).toHaveAttribute("aria-expanded", "false")
        await expect(parentHeader).toBeVisible()
        await expect(parentPanel).toBeHidden()
        await expect(replyItem).toBeHidden()

        await parentToggle.click()
        await expect(parentText).toBeVisible()
        const replyArticle = replyItem.locator(":scope > div.f-1 > article.comment")
        const replyHeader = replyArticle.locator(":scope > .content-metadata")
        const replyPanel = replyArticle.locator(":scope > .comment-panel")
        const replyText = replyPanel.locator(":scope > .comment-body > .markdown")
        const replyToggle = replyItem.locator(":scope > button.indent-line")
        await expect(replyHeader).toBeVisible()
        await expect(replyToggle).toHaveAttribute("aria-label", "Collapse Comment")

        await replyToggle.click()
        await expect(replyToggle).toHaveAttribute("aria-expanded", "false")
        await expect(replyHeader).toBeVisible()
        await expect(replyPanel).toBeHidden()
        await replyToggle.click()
        await expect(replyText).toBeVisible()

        await parentToggle.click()
        await parentToggle.click()
        await expect(parentText).toBeVisible()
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

test("opens post-comment and thread-reply composers", async ({ page, exampleServer, baseURL }) => {
    test.setTimeout(30_000)
    const author = exampleServer.users.postAuthor
    const commentContent = `Responsive comment ${uniqueTestId()}`
    await seedBrowserSession(page, author)

    let postId: string | undefined
    let commentId: string | undefined
    let threadId: string | undefined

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
        const postComment = page.locator(".post button.comment")
        const postReply = page.locator(".post button.reply")
        await expect(postComment).toBeVisible()
        await expect(postReply).toBeVisible()

        const commentReplyButton = commentItem.locator("button:has(.fa-reply)")
        await expect(commentReplyButton).toBeVisible()
        await commentReplyButton.click()
        const commentComposer = commentItem.locator(".reply-composer")
        await expect(commentComposer).toBeVisible()
        await commentComposer.locator("textarea").fill("A comment reply")
        const cancelComment = commentComposer.locator("button.danger:has(.fa-cancel)")
        await cancelComment.click()
        await expect(commentComposer).toBeHidden()

        await page.goto(`/thread/${threadId}`)
        const threadPanel = page.locator(".thread-detail")
        await expect(threadPanel).toBeVisible()
        const replyButton = threadPanel.locator("button:has(.fa-reply-all)")
        await expect(replyButton).toBeVisible()
        await replyButton.click()
        const threadComposer = threadPanel.locator(".reply-composer")
        await expect(threadComposer).toBeVisible()
        const replyText = threadComposer.getByRole("textbox", { name: "Markdown", exact: true })
        const overLimit = `${"\u{1F642}".repeat(256)}x`
        let replyRequests = 0
        page.on("request", request => {
            if (request.method() === "POST" && new URL(request.url()).pathname === `/api/thread/${threadId}/reply`) replyRequests++
        })
        await replyText.fill(overLimit)
        await threadComposer.getByRole("button", { name: "Reply", exact: true }).click()
        await expect(page.locator(".hint.warning")).toContainText("Reply must be no more than 512 characters.")
        await expect(replyText).toHaveValue(overLimit)
        expect(replyRequests).toBe(0)
        const cancelThread = threadComposer.locator("button.danger:has(.fa-cancel)")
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
