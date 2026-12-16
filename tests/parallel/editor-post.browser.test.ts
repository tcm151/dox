import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import type { Draft } from "../../shared/types"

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

