import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("hides posts from a muted topic in the dedicated posts feed", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
    const uniqueId = uniqueTestId()
    const title = `Muted topic browser ${uniqueId}`
    const topic = `topic:mutedTopicBrowser${uniqueId.slice(0, 8)}`
    const accessToken = authenticatedSession.accessToken
    const authorToken = exampleServer.users.postAuthor.accessToken
    let postId: string | undefined
    let filterApplied = false

    try {
        const createResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: authorToken },
            data: {
                title,
                content: "A unique post for the dedicated-feed browser check.",
                topics: [topic],
                images: [],
            },
        })
        expect(createResponse.ok()).toBe(true)
        postId = extractId(await createResponse.text())

        await page.goto("/feed/posts")
        const post = page.locator(".post.clickable").filter({ hasText: title })
        await expect(post).toBeVisible()

        const muteResponse = await page.request.post(apiUrl("/api/profile/filters/mute"), {
            headers: { Authorization: accessToken },
            data: { target: topic },
        })
        expect(muteResponse.ok()).toBe(true)
        filterApplied = true

        await page.locator("button.refresh").click()
        await expect(post).toHaveCount(0)
    }
    finally {
        if (filterApplied) {
            const unmuteResponse = await page.request.post(apiUrl("/api/profile/filters/unmute"), {
                headers: { Authorization: accessToken },
                data: { target: topic },
            })
            expect(unmuteResponse.ok()).toBe(true)
        }
        if (postId) {
            const cleanupPostResponse = await databaseQuery(accessToken, `DELETE post:${postId};`)
            expect(cleanupPostResponse.ok()).toBe(true)

            const cleanupTopicResponse = await databaseQuery(accessToken, `DELETE ${topic};`)
            expect(cleanupTopicResponse.ok()).toBe(true)
        }
    }
})
