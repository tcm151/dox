import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import type { Draft, AppSettings } from "../../shared/types"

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

test("rejects a thread image selection above the configured limit before upload", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/thread")
    const chooserPromise = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload", exact: true }).click()
    const chooser = await chooserPromise
    await chooser.setFiles(Array.from({ length: 4 }, (_, index) => ({
        name: `thread-limit-${index}.png`,
        mimeType: "image/png",
        buffer: Buffer.from("not uploaded"),
    })))
    const uploader = page.getByRole("dialog")
    await expect(uploader.getByRole("button", { name: "Upload 4 files" })).toBeVisible()
    let uploads = 0
    page.on("request", request => {
        if (new URL(request.url()).pathname === "/api/image/upload") uploads++
    })
    await uploader.getByRole("button", { name: "Upload 4 files" }).click()
    await expect(page.getByText("Threads can have at most 3 images.")).toBeVisible()
    await expect(uploader).toBeVisible()
    expect(uploads).toBe(0)
})

test("rejects thread submission when previously uploaded images exceed the limit", async ({ authenticatedPage: page }) => {
    await page.addInitScript(() => {
        sessionStorage.setItem("editorImages", JSON.stringify(Array.from({ length: 4 }, (_, index) => ({
            id: `media:staged${index}`,
            name: `Staged ${index}`,
            url: "/images/surrealdb-icon.png",
        }))))
    })
    await page.goto("/editor/thread")
    await page.getByRole("textbox", { name: "Content" }).fill("A valid thread with too many staged images.")
    const topics = page.getByRole("searchbox", { name: "Topics" })
    await topics.fill("limitfixture")
    await topics.press("Enter")
    let submissions = 0
    page.on("request", request => {
        if (new URL(request.url()).pathname === "/api/thread/add") submissions++
    })
    await page.getByRole("button", { name: "Submit", exact: true }).click()
    await expect(page.getByText("Threads can have at most 3 images.")).toBeVisible()
    expect(submissions).toBe(0)
})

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

test("keeps compact post editor actions accessibly named", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto("/editor/post")

    await expect(page.getByRole("button", { name: "Drafts", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Preview", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: /^(Save|Update)$/ })).toBeVisible()
})

test("preserves the editor's previous neutral surface colors", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")

    const color = (selector: string) => page.locator(selector).evaluate((element) => {
        const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
        if (!context) throw new Error("Unable to create a canvas context for color normalization")
        context.fillStyle = getComputedStyle(element).backgroundColor
        context.fillRect(0, 0, 1, 1)
        const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
        return `#${[red, green, blue]
            .map(channel => channel.toString(16).padStart(2, "0"))
            .join("")}`
    })

    expect(await color("main.page")).toBe("#f0f0f1")
    expect(await color("#post-title")).toBe("#f0f0f1")
    expect(await color(".markdown-editor header.toolbar")).toBe("#e0e0e3")
})

test("uses the link color for form hover and focus borders", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")
    const title = page.getByRole("textbox", { name: "Title" })
    const info = await page.locator("html").evaluate((root) => {
        const probe = document.createElement("span")
        probe.style.color = "var(--link)"
        root.append(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
        return color
    })

    await title.fill("Valid editor title")
    await title.blur()
    await title.hover()
    await expect.poll(() => title.evaluate(element => getComputedStyle(element).borderColor)).toBe(info)
    await title.focus()
    await expect.poll(() => title.evaluate(element => getComputedStyle(element).borderColor)).toBe(info)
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
        await expect(options.nth(0)).toHaveCSS("outline-style", "solid")
        await expect(options.nth(0)).toHaveCSS("outline-width", "2px")
        const linkColor = await page.locator("html").evaluate((root) => {
            const probe = document.createElement("span")
            probe.style.color = "var(--link)"
            root.append(probe)
            const color = getComputedStyle(probe).color
            probe.remove()
            return color
        })
        await expect(options.nth(0)).toHaveCSS("outline-color", linkColor)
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
        await expect(page.locator(".autocomplete aside")).toBeVisible()
        await expect(page.locator(".autocomplete aside [role='status']")).toHaveText("No matching results.")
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
        await expect(page.getByText("You must use one of the predefined topics.", { exact: true })).toBeVisible()
        await expect(input).toHaveValue("autocompleteb")

        await input.fill("autocompletea")
        await page.locator(".autocomplete .match").filter({ hasText: "autocompletea" }).click()
        await expect(page.getByText("autocompletea", { exact: true })).toBeVisible()
        await expect(input).toHaveValue("")
    })

    test("flips the topic autocomplete based on which half of the viewport contains the input", async ({ authenticatedPage: page }) => {
        await page.route(url => url.pathname === "/api/topic/available", route => route.fulfill({ json: autocompleteTopics }))
        await page.goto("/editor/post")

        const input = page.getByRole("searchbox", { name: "Topics" })
        const autocomplete = page.locator(".autocomplete")
        await autocomplete.evaluate(element => {
            element.style.position = "fixed"
            element.style.top = "10px"
            element.style.left = `${window.innerWidth - 60}px`
            element.style.width = "80px"
        })
        await input.fill("autocomplete")

        const dropdown = page.locator(".autocomplete aside")
        await expect(dropdown).toBeVisible()
        const viewportWidth = page.viewportSize()?.width
        if (!viewportWidth) throw new Error("Viewport width was unavailable.")
        await expect.poll(async () => {
            const bounds = await dropdown.boundingBox()
            return bounds ? bounds.x + bounds.width : Number.POSITIVE_INFINITY
        }).toBeLessThanOrEqual(viewportWidth)

        const inputBounds = await input.boundingBox()
        const dropdownBounds = await dropdown.boundingBox()
        if (!inputBounds || !dropdownBounds) throw new Error("Autocomplete bounds were unavailable.")
        expect(dropdownBounds.width).toBeGreaterThan(inputBounds.width)
        expect(dropdownBounds.x).toBeGreaterThanOrEqual(0)
        expect(dropdownBounds.x + dropdownBounds.width).toBeLessThanOrEqual(viewportWidth)
        await expect(dropdown).not.toHaveClass(/above/)
        await expect(dropdown).toHaveCSS("border-top-style", "dashed")
        await expect(dropdown).toHaveCSS("border-bottom-style", "solid")
        await expect(dropdown).toHaveCSS("border-top-left-radius", "0px")
        await expect(dropdown).toHaveCSS("border-bottom-left-radius", "4px")

        await autocomplete.evaluate(element => {
            element.style.top = "700px"
            window.dispatchEvent(new Event("resize"))
        })
        await expect(dropdown).toHaveClass(/above/)
        await expect(dropdown).toHaveCSS("border-top-style", "solid")
        await expect(dropdown).toHaveCSS("border-bottom-style", "dashed")
        await expect(dropdown).toHaveCSS("border-top-left-radius", "4px")
        await expect(dropdown).toHaveCSS("border-bottom-left-radius", "0px")
    })
})

test("keeps editor titles on one line at the mobile target widths", async ({ authenticatedPage: page }) => {
    const editors = [
        ["/editor/post", "New Post"],
        ["/editor/link", "New Link"],
        ["/editor/thread", "New Thread"],
        ["/editor/image", "New Gallery"],
    ]

    for (const [route, title] of editors) {
        await page.goto(route)
        const header = page.locator(".editor > header")

        for (const width of [390, 400]) {
            await page.setViewportSize({ width, height: 900 })
            const layout = await header.evaluate(element => {
                const title = element.querySelector("h1")!
                const actions = element.querySelector("div.row")!
                const titleBounds = title.getBoundingClientRect()
                const actionsBounds = actions.getBoundingClientRect()
                const text = document.createRange()
                text.selectNodeContents(title)
                return {
                    titleLines: text.getClientRects().length,
                    headerGap: actionsBounds.left - titleBounds.right,
                    actionsRight: actionsBounds.right,
                    headerRight: element.getBoundingClientRect().right,
                    documentFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
                }
            })

            expect(await header.locator("h1").textContent()).toBe(title)
            expect(layout.titleLines, `${route} at ${width}px`).toBe(1)
            expect(layout.headerGap).toBeGreaterThanOrEqual(8)
            expect(layout.actionsRight).toBeLessThanOrEqual(layout.headerRight + 1)
            expect(layout.documentFits).toBe(true)

            const submit = page.getByRole("button", { name: /Submit/ })
            await expect(submit).toBeVisible()
            const submitBounds = await submit.boundingBox()
            expect(submitBounds).toBeTruthy()
            if (submitBounds) {
                expect(submitBounds.x).toBeGreaterThanOrEqual(0)
                expect(submitBounds.x + submitBounds.width).toBeLessThanOrEqual(width)
            }

            if (route === "/editor/image") {
                const browse = page.locator("footer button.active").filter({ hasText: "Browse" })
                await expect(browse).toBeVisible()
                await expect(browse).toBeEnabled()
                await expect(browse.locator("span")).toBeVisible()
            }
        }
    }
})

test("saves and updates post drafts with the supported request fields", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const accessToken = authenticatedSession.accessToken
    const userId = authenticatedSession.user.id
    const title = `Draft contract ${uniqueTestId()}`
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
        expect(Object.keys(createBody).sort()).toEqual(["content", "images", "tags", "title", "topics"])
        expect(createBody).not.toHaveProperty("user")
        expect(createBody).not.toHaveProperty("time")
        await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible()

        const updatedTitle = `${title} updated`
        const updatedContent = "The saved draft was updated."
        await titleInput.fill(updatedTitle)
        await contentInput.fill(updatedContent)

        const updateResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === `/api/profile/drafts/${draftId}/update`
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
        expect(Object.keys(updateBody).sort()).toEqual(["content", "tags", "title", "topics"])
        expect(updateBody).not.toHaveProperty("replyTo")
        expect(updateBody).not.toHaveProperty("images")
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

test("blocks direct post and thread editor routes when publishing is disabled", async ({ authenticatedPage: page }) => {
    await page.route("**/api/settings/default", async (route) => {
        const response = await route.fetch()
        expect(response.ok()).toBe(true)
        const settings = await response.json() as AppSettings
        await route.fulfill({
            response,
            json: {
                ...settings,
                posts: { ...settings.posts, enabled: false },
                threads: { ...settings.threads, enabled: false },
            },
        })
    })

    await page.goto("/editor/post")
    await expect(page.getByRole("heading", { name: "New Post" })).toHaveCount(0)

    await page.goto("/editor/thread")
    await expect(page.getByRole("heading", { name: "New Thread" })).toHaveCount(0)
})

test("labels the editor fields for assistive technology", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/post")
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Content", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Bold", exact: true })).toBeVisible()

    await page.goto("/editor/link")
    await expect(page.getByRole("textbox", { name: "Link", exact: true })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Description", exact: true })).toBeVisible()
})
