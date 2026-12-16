import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import { extractId } from "../../shared/utils/records"

test("shows each non-empty post image alt text as a caption", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const title = `Post image captions ${uniqueTestId()}`
    const firstDescription = "First image description"
    const secondDescription = "Second linked image description"
    const content = [
        `![${firstDescription}](/images/surrealdb-icon.png)`,
        "",
        `[![${secondDescription}](/images/surrealdb-icon.png)](https://example.invalid/reference)`,
        "",
        "![](/images/surrealdb-icon.png)",
        "",
        "A paragraph with **preserved formatting**.",
    ].join("\n")
    let postId: string | undefined

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: authenticatedSession.accessToken },
            data: { title, content, topics: [], images: [] },
        })
        expect(postResponse.ok(), await postResponse.text()).toBe(true)
        postId = extractId(await postResponse.text())

        await page.goto(`/post/${postId}`)

        const contentArea = page.locator(".post .content")
        const captions = contentArea.locator(".markdown-image")
        await expect(captions).toHaveCount(2)
        await expect(captions.nth(0).locator("img")).toHaveAttribute("alt", firstDescription)
        await expect(captions.nth(0).locator(".markdown-image-caption")).toHaveText(firstDescription)
        await expect(captions.nth(1).locator("img")).toHaveAttribute("alt", secondDescription)
        await expect(captions.nth(1).locator(".markdown-image-caption")).toHaveText(secondDescription)
        await expect(contentArea.locator('a[href="https://example.invalid/reference"] .markdown-image')).toHaveCount(1)
        await expect(contentArea.locator("img")).toHaveCount(3)
        await expect(contentArea.locator("img").nth(2)).toHaveAttribute("alt", "")
        await expect(contentArea.locator(".markdown-image-caption")).toHaveCount(2)
        await expect(contentArea.locator("strong")).toHaveText("preserved formatting")
    }
    finally {
        if (postId) {
            const cleanup = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: authenticatedSession.accessToken },
            })
            expect(cleanup.ok(), await cleanup.text()).toBe(true)
        }
    }
})
