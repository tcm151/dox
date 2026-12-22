import { extractId } from "../../shared/utils/records"
import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import type { AppSettings, Draft } from "../../shared/types"

const autocompleteTopics = [
    "autocompletea",
    "autocompleteb",
    "autocompletec",
    "autocompleted",
    "autocompletee",
    "autocompletef",
    "autocompleteg",
    "autocompleteh",
    "autocompletei",
    "autocompletej",
    "autocompletek",
    "autocompletelabcdefghijk",
].map(id => ({ id: `topic:${id}`, score: 0 }))

test("loads the post editor without nested main landmarks or client initialization errors", async ({ authenticatedPage }) => {
    const pageErrors: string[] = []
    authenticatedPage.on("pageerror", error => pageErrors.push(error.message))

    await authenticatedPage.goto("/editor/post")
    await expect(authenticatedPage.locator(".editor.form")).toBeVisible()
    await expect(authenticatedPage.locator(".editor.form").getByRole("main")).toHaveCount(0)
    await expect(authenticatedPage.locator("main#app")).toHaveCount(1)
    await expect(authenticatedPage.locator("main.page")).toHaveCount(1)
    await expect(authenticatedPage.locator("main.page main")).toHaveCount(0)
    expect(pageErrors).toEqual([])
})

test("keeps content tags usable when replying to a post with a long title", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const title = `LongReply${uniqueTestId()}${"W".repeat(80)}`
    const headers = { Authorization: authenticatedSession.accessToken }
    const response = await page.request.post(apiUrl("/api/post/add"), {
        headers,
        data: { title, content: "A post to reply to.", topics: [], images: [] },
    })
    expect(response.ok(), await response.text()).toBe(true)
    const postId = extractId(await response.text())
    if (!postId) throw new Error("The reply target did not return a post ID.")

    try {
        await page.setViewportSize({ width: 390, height: 800 })
        await page.goto(`/editor/post?replyTo=${postId}`)
        const header = page.locator(".editor.form > header")
        const reply = header.locator(".reply-to")
        const spoiler = header.getByRole("button", { name: "Spoiler", exact: true })
        const nsfw = header.getByRole("button", { name: "NSFW", exact: true })
        await expect(reply).toHaveText(title)

        for (const width of [390, 400, 1280]) {
            await page.setViewportSize({ width, height: 800 })
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
            for (const control of [reply, spoiler, nsfw]) {
                await expect(control).toBeInViewport({ ratio: 0.99 })
            }
            await spoiler.click()
            await expect(spoiler).toHaveClass(/\bdanger\b/)
            await spoiler.click()
            await expect(spoiler).not.toHaveClass(/\bdanger\b/)
        }
    }
    finally {
        const cleanup = await page.request.get(apiUrl(`/api/post/${postId}/delete`), { headers })
        expect(cleanup.ok(), await cleanup.text()).toBe(true)
    }
})

test.describe("topic autocomplete", () => {
    test("preserves topic autocomplete matching, option cap, and selection behavior", async ({ authenticatedPage: page }) => {
        const pinnedFeedResponse = page.waitForResponse(response =>
            new URL(response.url()).pathname === "/api/feed/pinned",
        )
        await page.goto("/feed/home")
        expect((await pinnedFeedResponse).ok()).toBe(true)
        await page.route(url => url.pathname === "/api/topic/available", route => route.fulfill({ json: autocompleteTopics }))
        await page.getByRole("link", { name: "Submit" }).click()
        await expect(page).toHaveURL(/\/editor\/post$/)

        const input = page.getByRole("searchbox", { name: "Topics" })
        await expect(input).toBeVisible()
        await input.fill("autocomplete")

        const options = page.locator(".autocomplete .match")
        await expect(options).toHaveCount(10)
        await input.press("ArrowDown")
        await expect(options.nth(0)).toHaveClass(/selected/)
        await input.press("ArrowDown")
        await expect(options.nth(1)).toHaveClass(/selected/)
        await input.press("ArrowUp")
        await expect(options.nth(0)).toHaveClass(/selected/)
        await input.press("Enter")
        await expect(page.getByText("autocompletea", { exact: true })).toBeVisible()
        await expect(input).toHaveValue("")

        await input.fill("autocomplete")
        await options.nth(1).click()
        await expect(page.getByText("autocompleteb", { exact: true })).toBeVisible()
        await expect(input).toHaveValue("")

        await input.fill("newtopic")
        await input.press("Enter")
        await expect(page.getByText("newtopic", { exact: true })).toBeVisible()
        await expect(input).toHaveValue("")

        await input.fill("missingautocomplete")
        const dropdown = page.locator(".autocomplete").filter({ has: input }).locator("aside")
        await expect(dropdown.getByRole("status")).toBeVisible()
        await expect(dropdown.locator(".match.clickable")).toHaveCount(0)
    })

    test("keeps restricted topics enforced when selecting autocomplete options", async ({ authenticatedPage: page }) => {
        await page.route(url => url.pathname === "/api/settings/default", async route => {
            const response = await route.fetch()
            expect(response.ok()).toBe(true)
            const settings = await response.json() as AppSettings
            await route.fulfill({
                response,
                json: {
                    ...settings,
                    topics: {
                        ...settings.topics,
                        restrict: true,
                        allowed: ["topic:autocompletea"],
                    },
                },
            })
        })
        await page.route(url => url.pathname === "/api/topic/available", route => route.fulfill({ json: autocompleteTopics }))
        await page.goto("/editor/post")

        const input = page.getByRole("searchbox", { name: "Topics" })
        await input.fill("autocompleteb")
        await page.locator(".autocomplete .match").filter({ hasText: "autocompleteb" }).click()
        await expect(page.locator(".hint.warning").filter({ hasText: /predefined topics/i })).toBeVisible()
        await expect(input).toHaveValue("autocompleteb")

        await input.fill("autocompletea")
        await page.locator(".autocomplete .match").filter({ hasText: "autocompletea" }).click()
        await expect(page.getByText("autocompletea", { exact: true })).toBeVisible()
        await expect(input).toHaveValue("")
    })

})

test("saves and updates post drafts with the supported request fields", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const accessToken = authenticatedSession.accessToken
    const userId = authenticatedSession.user.id
    const title = "x"
    const content = "A draft with a typed creation request."
    let draftId: string | undefined

    try {
        await page.goto("/editor/post")
        const titleInput = page.getByRole("textbox", { name: "Title", exact: true })
        const contentInput = page.getByRole("textbox", { name: "Content", exact: true })
        await titleInput.fill(title)
        await contentInput.fill(content)

        const createResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === "/api/profile/drafts/add"
            && response.request().method() === "POST",
        )
        await page.getByRole("button", { name: /Save/ }).click()
        const createResponse = await createResponsePromise
        expect(createResponse.ok()).toBe(true)

        const createdDraft = await createResponse.json() as Draft
        draftId = extractId(createdDraft.id)
        if (!draftId) throw new Error("The created draft did not return an ID.")
        expect(createdDraft).toMatchObject({ user: userId, title, content })

        const createBody = createResponse.request().postDataJSON() as Record<string, unknown>
        expect(Object.keys(createBody).sort()).toEqual(["content", "images", "tags", "title", "topics", "type"])
        expect(createBody).not.toHaveProperty("user")
        expect(createBody).not.toHaveProperty("time")
        await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible()

        const updatedTitle = `${"x".repeat(126)}\u{1F642}`
        const overLimitTitle = `${updatedTitle}x`
        const updatedContent = "The saved draft was updated."
        const updatePath = `/api/profile/drafts/${draftId}/update`
        let updateRequests = 0
        page.on("request", request => {
            if (new URL(request.url()).pathname === updatePath && request.method() === "POST") {
                updateRequests++
            }
        })

        await titleInput.fill(overLimitTitle)
        await titleInput.press("Control+s")
        await expect(page.locator(".hint.warning")).toContainText("Title must be no more than 128 characters.")
        await expect(titleInput).toHaveValue(overLimitTitle)

        await titleInput.fill(updatedTitle)
        await contentInput.fill(updatedContent)

        const updateResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === updatePath
            && response.request().method() === "POST",
        )
        await page.getByRole("button", { name: /Update/ }).click()
        const updateResponse = await updateResponsePromise
        expect(updateResponse.ok()).toBe(true)
        expect(await updateResponse.json() as Draft).toMatchObject({
            id: `draft:${draftId}`,
            user: userId,
            title: updatedTitle,
            content: updatedContent,
        })

        const updateBody = updateResponse.request().postDataJSON() as Record<string, unknown>
        expect(Object.keys(updateBody).sort()).toEqual(["content", "images", "tags", "title", "topics", "type"])
        expect(updateBody).not.toHaveProperty("replyTo")
        expect(updateBody.images).toEqual([])
        expect(updateRequests).toBe(1)
        await expect(page.getByText("Draft updated.", { exact: true })).toBeVisible()

        const draftsResponse = await page.request.get(apiUrl("/api/profile/drafts"), {
            headers: { Authorization: accessToken },
        })
        expect(draftsResponse.ok()).toBe(true)
        const drafts = await draftsResponse.json() as Draft[]
        expect(drafts.find(draft => extractId(draft.id) === draftId)).toMatchObject({
            title: updatedTitle,
            content: updatedContent,
        })
    }
    finally {
        if (draftId) {
            const response = await page.request.post(apiUrl(`/api/profile/drafts/${draftId}/delete`), {
                headers: { Authorization: accessToken },
            })
            expect(response.ok()).toBe(true)
        }
    }
})

test("formats selected Markdown and toggles the rendered post preview", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/editor/post")

    const title = authenticatedPage.getByRole("textbox", { name: "Title", exact: true })
    const content = authenticatedPage.getByRole("textbox", { name: "Content", exact: true })
    await title.fill("Preview interaction sample")
    await content.fill("selected words")
    await content.selectText()
    await authenticatedPage.locator('button[title="Bold"]').click()
    await expect(content).toHaveValue("**selected words**")

    await authenticatedPage.getByRole("button", { name: /Preview/ }).click()
    await expect(authenticatedPage.locator(".editor.form")).toBeHidden()
    await expect(authenticatedPage.locator(".preview")).toBeVisible()
    await expect(authenticatedPage.locator(".preview h1")).toHaveText("Preview interaction sample")
    await expect(authenticatedPage.locator(".preview strong")).toHaveText("selected words")

    await authenticatedPage.getByRole("button", { name: /Preview/ }).click()
    await expect(content).toBeVisible()
    await expect(content).toHaveValue("**selected words**")
})

test("keeps the populated publication editor writable without scrolling its actions away", async ({ page, authenticatedSession }) => {
    const user = { ...authenticatedSession.user, roles: [...authenticatedSession.user.roles, "author" as const] }
    await seedBrowserSession(page, { ...authenticatedSession, user })
    await page.route(url => url.pathname === "/api/settings/default", async route => {
        const response = await route.fetch()
        expect(response.ok()).toBe(true)
        const settings = await response.json() as AppSettings
        await route.fulfill({
            response,
            json: {
                ...settings,
                publications: { ...settings.publications, enabled: true },
                topics: { ...settings.topics, restrict: false, perSubmission: 3 },
            },
        })
    })
    const tier = "subscriptionTier:basic"
    await page.route(url => url.pathname === "/api/membership/tiers", route => route.fulfill({
        json: [{ id: tier, name: "Basic", level: 1 }],
    }))
    const owner = { id: user.id, name: user.name, roles: user.roles }
    const stagedImages = [
        { id: "media:editorLayoutFirst", name: "First image" },
        { id: "media:editorLayoutSecond", name: "Second image" },
    ].map(image => ({ ...image, user: owner, url: "/images/surrealdb-icon.png" }))
    await page.addInitScript(images => {
        sessionStorage.setItem("editorImages:post", JSON.stringify(images))
    }, stagedImages)
    await page.setViewportSize({ width: 390, height: 700 })
    await page.goto("/editor/post")

    await page.getByRole("textbox", { name: "Title", exact: true }).fill("Populated publication editor")
    await page.getByRole("combobox", { name: /Membership Access/ }).selectOption(tier)
    const excerpt = page.getByRole("textbox", { name: "Public Excerpt", exact: true })
    const content = page.getByRole("textbox", { name: "Content", exact: true })
    await excerpt.fill("Public summary")
    await expect(page.locator(".uploaded-images .slide")).toHaveCount(2)
    const previewImage = page.getByRole("combobox", { name: /Preview Image/ })
    await previewImage.selectOption("media:editorLayoutFirst")
    await content.fill("Members-only draft")
    const topics = page.getByRole("searchbox", { name: "Topics" })
    for (const topic of ["longpublicationtopic", "anotherpublicationtopic", "editorlayoutverification"]) {
        await topics.fill(topic)
        await topics.press("Enter")
        await expect(page.getByText(topic, { exact: true })).toBeVisible()
    }

    const fields = page.locator(".editor-fields")
    const scrollTop = () => fields.evaluate(element => element.scrollTop)
    await expect(topics).toBeInViewport()
    await expect.poll(scrollTop).toBeGreaterThan(0)
    const footer = page.locator(".editor-stage + footer")
    for (const viewport of [{ width: 390, height: 700 }, { width: 1280, height: 720 }, { width: 1440, height: 960 }]) {
        await page.setViewportSize(viewport)
        expect(await excerpt.evaluate(element => element.clientHeight)).toBeGreaterThanOrEqual(80)
        expect(await content.evaluate(element => element.clientHeight)).toBeGreaterThanOrEqual(120)
        expect(await fields.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
        for (const name of ["Submit", "Preview", "Upload", "Save"]) {
            await expect(footer.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 0.99 })
        }
    }

    await page.setViewportSize({ width: 390, height: 700 })
    const maximize = page.locator(".markdown-editor").filter({ has: content }).getByRole("button", { name: "Maximize" })
    await maximize.scrollIntoViewIfNeeded()
    const beforeFullscreen = await scrollTop()
    await maximize.click()
    await expect(page.getByRole("dialog", { name: "Content Editor" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog", { name: "Content Editor" })).toHaveCount(0)
    await expect.poll(scrollTop).toBe(beforeFullscreen)

    const preview = footer.getByRole("button", { name: "Preview", exact: true })
    await preview.click()
    await expect(page.locator(".preview")).toContainText("Members-only draft")
    await preview.click()
    await expect(content).toHaveValue("Members-only draft")
    await expect(excerpt).toHaveValue("Public summary")
    await expect(previewImage).toHaveValue("media:editorLayoutFirst")
})

test("pastes an uploaded image description as Markdown alt text", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const { id, name, roles } = authenticatedSession.user
    const uploadedImage = {
        id: `media:${uniqueTestId()}`,
        user: { id, name, roles },
        url: apiUrl("/images/surrealdb-icon.png"),
        description: "A [descriptive] image",
        name: "surrealdb-icon.png",
    }

    await page.addInitScript((image) => {
        sessionStorage.setItem("editorImages:post", JSON.stringify([image]))
    }, uploadedImage)
    await page.goto("/editor/post")
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])

    const markdown = `![A \\[descriptive\\] image](${uploadedImage.url})`
    await page.locator(".uploaded-images img").click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(markdown)

    const content = page.getByRole("textbox", { name: "Content", exact: true })
    await content.focus()
    await page.keyboard.press("Control+V")
    await expect(content).toHaveValue(markdown)

    await page.getByRole("button", { name: /Preview/ }).click()
    await expect(page.locator(".preview .markdown-image-caption")).toHaveText(uploadedImage.description)
})

test("keeps a saved draft when publishing fails and removes it after success", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const marker = uniqueTestId()
    const title = `Publish draft ${marker}`
    const accessToken = authenticatedSession.accessToken
    const createdResponse = await page.request.post(apiUrl("/api/profile/drafts/add"), {
        headers: { Authorization: accessToken },
        data: {
            type: "post",
            title,
            content: `Draft content ${marker}`,
            tags: [],
            topics: [],
            images: [],
        },
    })
    expect(createdResponse.ok(), await createdResponse.text()).toBe(true)
    const createdDraft = await createdResponse.json() as Draft
    const draftId = extractId(createdDraft.id)
    if (!draftId) throw new Error("The draft did not return a valid ID.")
    let draftDeleted = false
    let publishSucceeds = false
    let publishAttempts = 0

    try {
        await page.route("**/api/post/add", route => {
            publishAttempts++
            return route.fulfill(publishSucceeds
                ? { status: 200, json: "post:publishedDraft" }
                : { status: 400, json: { statusCode: 400, statusMessage: "Temporary publish failure." } })
        })
        await page.route(url => url.pathname === "/api/topic/available", route =>
            route.fulfill({ json: autocompleteTopics }),
        )
        await page.goto(`/editor/post?draft=${draftId}`)
        const topics = page.getByRole("searchbox", { name: "Topics" })
        await topics.fill("autocomplete")
        await topics.press("ArrowDown")
        await topics.press("Enter")
        await expect(page.getByText("autocompletea", { exact: true })).toBeVisible()
        await expect(topics).toHaveValue("")

        const submit = page.getByRole("button", { name: "Submit", exact: true })
        const titleInput = page.getByRole("textbox", { name: "Title", exact: true })
        const incompleteTitle = "  abc  "
        await titleInput.fill(incompleteTitle)
        await submit.click()
        await expect(page.getByText("Title must be at least 4 characters after trimming.", { exact: true })).toBeVisible()
        await expect(titleInput).toHaveValue(incompleteTitle)
        expect(publishAttempts).toBe(0)
        await titleInput.fill(title)

        const failedPublish = page.waitForResponse(response =>
            new URL(response.url()).pathname === "/api/post/add",
        )
        await submit.click()
        expect((await failedPublish).ok()).toBe(false)
        await expect(submit).toBeEnabled()

        const retainedDraft = await page.request.get(apiUrl(`/api/profile/drafts/${draftId}`), {
            headers: { Authorization: accessToken },
        })
        expect(retainedDraft.ok()).toBe(true)

        publishSucceeds = true
        const deleteDraft = page.waitForResponse(response =>
            new URL(response.url()).pathname === `/api/profile/drafts/${draftId}/delete`,
        )
        await submit.click()
        const deleteResponse = await deleteDraft
        expect(deleteResponse.ok()).toBe(true)
        draftDeleted = true

        const deletedDraft = await page.request.get(apiUrl(`/api/profile/drafts/${draftId}`), {
            headers: { Authorization: accessToken },
        })
        expect(deletedDraft.status()).toBe(404)
    }
    finally {
        if (!draftDeleted) {
            const response = await page.request.post(apiUrl(`/api/profile/drafts/${draftId}/delete`), {
                headers: { Authorization: accessToken },
                timeout: 5000,
            })
            expect(response.ok()).toBe(true)
        }
    }
})

test("finds and replaces literal Markdown text with keyboard and toolbar controls", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")

    const content = page.getByRole("textbox", { name: "Content", exact: true })
    const draft = "one C++ two c++ three C++"
    await content.fill(draft)
    await content.press("ControlOrMeta+f")
    const panel = page.getByRole("region", { name: "Find and Replace" })
    const find = panel.getByRole("textbox", { name: "Find", exact: true })
    const replacement = panel.getByRole("textbox", { name: "Replace With" })
    const status = panel.getByRole("status")
    const next = panel.getByRole("button", { name: "Next Match" })
    const replace = panel.getByRole("button", { name: "Replace", exact: true })
    const replaceAll = panel.getByRole("button", { name: "Replace All" })
    const highlight = page.locator(".markdown-editor .find-highlight rect")

    await expect(find).toBeFocused()
    await find.fill("missing text")
    await expect(status).toHaveText("No matches.")
    await expect(next).toBeDisabled()
    await expect(replaceAll).toBeDisabled()

    await find.fill("C++")
    await expect(status).toHaveText("1 of 3 matches")
    await expect(highlight).toBeVisible()
    const firstHighlight = await highlight.boundingBox()
    if (!firstHighlight) throw new Error("Missing the active Find highlight.")
    await find.dispatchEvent("keydown", { key: "Enter", isComposing: true })
    await expect(find).toBeFocused()
    await expect(status).toHaveText("1 of 3 matches")
    await page.keyboard.press("Enter")
    await expect(status).toHaveText("2 of 3 matches")
    await page.keyboard.press("Enter")
    await expect(status).toHaveText("3 of 3 matches")
    await expect(find).toBeFocused()
    await expect(content).toHaveValue(draft)
    expect(await content.evaluate(element => [element.selectionStart, element.selectionEnd])).toEqual([22, 25])
    await expect.poll(async () => (await highlight.boundingBox())?.x ?? -Infinity).toBeGreaterThan(firstHighlight.x)
    await page.keyboard.press("Shift+Enter")
    await expect(status).toHaveText("2 of 3 matches")
    await page.keyboard.press("Enter")
    await next.click()
    await expect(status).toHaveText("1 of 3 matches")
    expect(await content.evaluate(element => [element.selectionStart, element.selectionEnd])).toEqual([4, 7])

    await replacement.fill("$&")
    await replace.click()
    await expect(content).toHaveValue("one $& two c++ three C++")
    await expect(status).toHaveText("1 of 2 matches")
    await expect(highlight).toBeVisible()
    await replacement.fill("")
    await replaceAll.click()
    await expect(content).toHaveValue("one $& two  three ")
    await expect(status).toHaveText("No matches.")
    await expect(highlight).toHaveCount(0)

    await expect(find).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(panel).toBeHidden()
    await expect(content).toBeFocused()
})

test("reveals find and replace matches beyond soft-wrapped lines", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 800, height: 600 })
    await page.goto("/editor/post")

    const content = page.getByRole("textbox", { name: "Content", exact: true })
    const gap = "This long source line wraps in the Markdown editor. ".repeat(100)
    const wrapped = `Wrapped ${gap.slice(0, 260).trimEnd()}`
    const draft = `needle\n${gap}\nneedle\nWrapped ${gap}\nneedle finish`
    await content.fill(draft)
    await content.evaluate(element => element.setSelectionRange(0, 0))
    await page.locator(".markdown-editor").getByRole("button", { name: "Maximize" }).click()
    await content.press("ControlOrMeta+f")

    const panel = page.getByRole("region", { name: "Find and Replace" })
    const find = panel.getByRole("textbox", { name: "Find", exact: true })
    const status = panel.getByRole("status")
    const highlight = page.getByRole("dialog", { name: "Content Editor" }).locator(".find-highlight rect")
    const scrollProgress = () => content.evaluate(element => element.scrollTop / (element.scrollHeight - element.clientHeight))
    const scrollRemaining = () => content.evaluate(element => element.scrollHeight - element.clientHeight - element.scrollTop)
    const selection = () => content.evaluate(element => [element.selectionStart, element.selectionEnd])

    await find.fill(wrapped)
    await expect.poll(() => highlight.count()).toBeGreaterThan(1)
    const firstLineBottom = await highlight.first().evaluate(rect => {
        if (!(rect instanceof SVGRectElement)) throw new Error("Missing the wrapped Find highlight.")
        return rect.y.baseVal.value + rect.height.baseVal.value
    })
    await find.clear()
    await expect(highlight).toHaveCount(0)
    const { scrollTop: edgeScroll, clientHeight } = await content.evaluate((element, bottom) => {
        element.scrollTop = Math.ceil(bottom) - element.clientHeight + 2
        return { scrollTop: element.scrollTop, clientHeight: element.clientHeight }
    }, firstLineBottom)
    expect(firstLineBottom - edgeScroll).toBeGreaterThan(clientHeight - 4)
    expect(firstLineBottom - edgeScroll).toBeLessThanOrEqual(clientHeight)
    await find.fill(wrapped)
    await expect(highlight.first()).toBeInViewport({ ratio: 0.99 })
    await expect(highlight.last()).toBeInViewport({ ratio: 0.99 })
    expect(await content.evaluate(element => element.scrollTop)).toBeGreaterThan(edgeScroll)

    await find.fill("finish")
    await expect.poll(scrollRemaining).toBeLessThanOrEqual(1)
    expect(await selection()).toEqual([draft.length - "finish".length, draft.length])
    await expect(find).toBeFocused()
    await find.fill("needle")
    await expect.poll(() => content.evaluate(element => element.scrollTop)).toBeLessThanOrEqual(1)
    expect(await selection()).toEqual([0, "needle".length])

    await panel.getByRole("textbox", { name: "Replace With" }).fill("updated")
    await panel.getByRole("button", { name: "Replace", exact: true }).click()
    await expect(status).toHaveText("1 of 2 matches")
    const secondMatch = "updated\n".length + gap.length + 1
    expect(await selection()).toEqual([secondMatch, secondMatch + "needle".length])
    await expect.poll(scrollProgress).toBeGreaterThan(0.25)
    await expect.poll(scrollProgress).toBeLessThan(0.75)

    await find.press("Enter")
    await expect(status).toHaveText("2 of 2 matches")
    await expect.poll(scrollRemaining).toBeLessThanOrEqual(1)
    await expect(highlight).toBeInViewport({ ratio: 0.99 })
    await expect(find).toBeFocused()
    await panel.getByRole("button", { name: "Previous Match" }).click()
    await expect(status).toHaveText("1 of 2 matches")
    await expect.poll(scrollProgress).toBeLessThan(0.75)
})

test("maximizes the Markdown editor and restores its text selection and page scroll", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto("/editor/post")

    const content = page.getByRole("textbox", { name: "Content", exact: true })
    await content.fill("Keep this selected text")
    await content.evaluate(element => element.setSelectionRange(5, 9))

    const editor = page.locator(".markdown-editor")
    const maximize = editor.getByRole("button", { name: "Maximize" })
    const toolbarButtonAlignedRight = () => editor.evaluate((element) => {
        const toolbar = element.querySelector("header.toolbar")
        const button = toolbar?.querySelector("button.maximize")
        if (!toolbar || !button) return false

        const toolbarStyle = getComputedStyle(toolbar)
        const toolbarRight = toolbar.getBoundingClientRect().right - Number.parseFloat(toolbarStyle.paddingRight)
        return Math.abs(button.getBoundingClientRect().right - toolbarRight) < 1
    })
    await expect.poll(toolbarButtonAlignedRight).toBe(true)
    await maximize.scrollIntoViewIfNeeded()
    const pageScroll = page.locator("main.page")
    const scrollBefore = await pageScroll.evaluate(element => element.scrollTop)

    await maximize.click()
    const dialog = page.getByRole("dialog", { name: "Content Editor" })
    await expect(dialog).toBeVisible()
    await expect(dialog.locator("label").filter({ hasText: /^Content$/ })).toBeHidden()
    await expect(dialog.getByRole("textbox", { name: "Content", exact: true })).toBeVisible()
    expect(await dialog.evaluate(element => element.getAnimations().some(animation => animation.playState === "running"))).toBe(true)
    await dialog.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)))
    await expect.poll(toolbarButtonAlignedRight).toBe(true)
    await expect(content).toBeFocused()
    await expect(content).toHaveCSS("outline-style", "none")
    await expect(content).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)")
    const writingArea = await content.evaluate(element => {
        const dialog = element.closest('[role="dialog"]')
        if (!dialog) throw new Error("The Markdown source is outside the fullscreen dialog.")

        const { left, right, width } = element.getBoundingClientRect()
        const bounds = dialog.getBoundingClientRect()
        const { paddingLeft, paddingRight } = getComputedStyle(element)
        const leftInset = Number.parseFloat(paddingLeft)
        const rightInset = Number.parseFloat(paddingRight)
        const gutters = width - element.clientWidth
        const contentWidth = 60 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
        return {
            centered: Math.abs((left - bounds.left + leftInset) - (bounds.right - right + rightInset)) < 1,
            standardWidth: Math.abs((element.clientWidth - leftInset - rightInset) - (contentWidth - gutters)) < 1,
            viewportEdge: Math.abs(right - bounds.right) < 1,
        }
    })
    expect(writingArea).toEqual({ centered: true, standardWidth: true, viewportEdge: true })
    expect(await content.evaluate(element => [element.selectionStart, element.selectionEnd])).toEqual([5, 9])

    await dialog.getByRole("button", { name: "Restore Editor" }).click()
    await expect(page.getByRole("dialog", { name: "Content Editor" })).toHaveCount(0)
    await editor.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)))
    await expect.poll(toolbarButtonAlignedRight).toBe(true)
    await expect(content).toBeFocused()
    await expect(content).toHaveValue("Keep this selected text")
    expect(await content.evaluate(element => [element.selectionStart, element.selectionEnd])).toEqual([5, 9])
    expect(await pageScroll.evaluate(element => element.scrollTop)).toBe(scrollBefore)
})

test("keeps Find above the scrolling fullscreen editor and closes it first with Escape", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")

    const draft = "Keep editing after Escape\n".repeat(100)
    const content = page.getByRole("textbox", { name: "Content", exact: true })
    await content.fill(draft)
    await page.locator(".markdown-editor").getByRole("button", { name: "Maximize" }).click()

    const dialog = page.getByRole("dialog", { name: "Content Editor" })
    await expect(dialog).toBeVisible()
    await dialog.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)))
    await content.press("ControlOrMeta+f")
    const panel = dialog.getByRole("region", { name: "Find and Replace" })
    await expect(panel).toBeVisible()
    const panelTop = await panel.evaluate(element => element.getBoundingClientRect().top)
    await content.hover()
    await content.evaluate(element => { element.scrollTop = 0 })
    await page.mouse.wheel(0, 400)
    await expect.poll(() => content.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
    expect(Math.abs(await panel.evaluate(element => element.getBoundingClientRect().top) - panelTop)).toBeLessThan(1)
    await page.keyboard.press("Escape")
    await expect(panel).toBeHidden()
    await expect(dialog).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
    await expect(content).toBeVisible()
    await expect(content).toBeFocused()
    await expect(content).toHaveValue(draft)
})

test("fits a reduced mobile visual viewport while fullscreen", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    await page.goto("/editor/post")

    const content = page.getByRole("textbox", { name: "Content", exact: true })
    await content.focus()
    await page.locator(".markdown-editor").getByRole("button", { name: "Maximize" }).click()
    const dialog = page.getByRole("dialog", { name: "Content Editor" })
    await expect(dialog).toBeVisible()
    await dialog.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)))
    const toolbarButtonAlignedRight = await dialog.evaluate((element) => {
        const toolbar = element.querySelector("header.toolbar")
        const button = toolbar?.querySelector("button.maximize")
        if (!toolbar || !button) return false

        const toolbarStyle = getComputedStyle(toolbar)
        const toolbarRight = toolbar.getBoundingClientRect().right - Number.parseFloat(toolbarStyle.paddingRight)
        return Math.abs(button.getBoundingClientRect().right - toolbarRight) < 1
    })
    expect(toolbarButtonAlignedRight).toBe(true)

    await page.setViewportSize({ width: 390, height: 320 })
    await expect.poll(async () => {
        const bounds = await dialog.boundingBox()
        const viewportHeight = await page.evaluate(() => window.visualViewport?.height ?? window.innerHeight)
        return bounds !== null && bounds.height <= viewportHeight + 1
    }).toBe(true)
    await expect(content).toBeVisible()
    const longLine = "A line of Markdown that should wrap. ".repeat(60) + "x".repeat(512)
    await content.fill(longLine)
    await expect.poll(() => content.evaluate(element => ({
        wraps: element.scrollHeight > element.clientHeight,
        fitsHorizontally: element.scrollWidth <= element.clientWidth + 1,
    }))).toEqual({ wraps: true, fitsHorizontally: true })
    await expect(content).toHaveValue(longLine)
})

