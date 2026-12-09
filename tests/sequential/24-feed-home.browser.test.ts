import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("renders a plain-text excerpt of the beginning of the post", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const uniqueId = uniqueTestId()
    const title = `Markdown excerpt ${uniqueId}`
    const content = [
        "# Preview heading",
        "First **bold** sentence with [reference link][ref].",
        "Second _italic_ sentence.",
        "Third `inline code` sentence.",
        "Fourth sentence should not appear.",
        "",
        "Padding ".repeat(80),
        "[ref]: https://example.invalid/reference",
    ].join("\n")
    const accessToken = authenticatedSession.accessToken
    let postId: string | undefined

    try {
        const response = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: { title, content, topics: [], images: [] },
        })
        expect(response.ok()).toBe(true)
        postId = extractId(await response.text())

        await page.goto("/feed/home")
        const preview = page.locator(".post.clickable").filter({ hasText: title }).locator(".content-preview")
        await expect(preview).toContainText("First bold sentence with reference link. Second italic sentence. Third inline code sentence.")
    }
    finally {
        if (postId) {
            const response = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: accessToken },
            })
            expect(response.ok()).toBe(true)
        }
    }
})

test("renders link previews in the home feed", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
    const uniqueId = uniqueTestId()
    const title = `Feed link browser ${uniqueId}`
    const description = `Feed metadata description ${uniqueId}`
    const accessToken = authenticatedSession.accessToken
    const userId = authenticatedSession.user.id
    let created = false

    try {
        const createResponse = await databaseQuery(accessToken, `CREATE ONLY link:feedBrowser${uniqueId} SET user = ${userId}, title = ${JSON.stringify(title)}, url = "https://example.invalid/article", preview = { title: "Feed publisher title", description: ${JSON.stringify(description)} }, topics = [];`)
        expect(createResponse.ok()).toBe(true)
        created = true

        await page.goto("/feed/home")
        const preview = page.locator(".link-preview").filter({ hasText: title })
        await expect(preview).toBeVisible()
        await expect(preview.getByText(description, { exact: false })).toBeVisible()
    }
    finally {
        if (created) {
            const deleteResponse = await databaseQuery(accessToken, `DELETE link:feedBrowser${uniqueId};`)
            expect(deleteResponse.ok()).toBe(true)
        }
    }
})
