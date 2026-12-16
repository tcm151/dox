import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("persists vote changes and supports switching vote categories", async ({ authenticatedPage: page, exampleServer, apiUrl }) => {
    const headers = { Authorization: exampleServer.users.postAuthor.accessToken }
    const response = await page.request.post(apiUrl("/api/post/add"), {
        headers,
        data: { title: `Vote animation ${uniqueTestId()}`, content: "Vote animation test post.", topics: [], images: [] },
    })
    expect(response.ok()).toBe(true)
    const postIdValue = await response.text()
    const postId = extractId(postIdValue)
    if (!postId) throw new Error("Missing vote animation post ID.")

    const voteApi = (url: URL) => url.pathname.startsWith(`/api/vote/${postIdValue}/`)
    const postHeader = page.locator(".post > header")
    const positive = postHeader.locator(".tag.positive")
    const misleading = postHeader.locator(".tag.misleading")
    const negative = postHeader.locator(".tag.negative")
    try {
        await page.goto(`/post/${postId}`)
        await expect(positive).toBeVisible()
        await expect(positive).not.toHaveClass(/voted/)

        const savedVote = page.waitForResponse(response => voteApi(new URL(response.url())))
        await positive.click()
        expect((await savedVote).ok()).toBe(true)
        await expect(positive).toHaveClass(/voted/)

        await page.reload()
        await expect(positive).toHaveClass(/voted/)

        await page.route(voteApi, route => route.fulfill({ json: {} }))
        for (const [index, control] of [positive, misleading, negative, positive].entries()) {
            await control.click()
            if (index === 0) await expect(control).not.toHaveClass(/voted/)
            else await expect(control).toHaveClass(/voted/)
        }
    }
    finally {
        const cleanup = await page.request.get(apiUrl(`/api/post/${postId}/delete`), { headers })
        expect(cleanup.ok()).toBe(true)
    }
})
