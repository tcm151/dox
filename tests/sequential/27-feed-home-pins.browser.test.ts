import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import type { Pin } from "../../shared/types"
import { uniqueTestId } from "../utils/test-data"

test("marks active home pins in the feed", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const title = `Home pin browser ${uniqueTestId()}`
    const accessToken = authenticatedSession.accessToken
    let postId: string | undefined
    let pinId: string | undefined

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: { title, content: "An active home pin preview fixture.", topics: [], images: [] },
        })
        expect(postResponse.ok()).toBe(true)
        postId = extractId(await postResponse.text())

        const pinResponse = await page.request.post(apiUrl(`/api/post/${postId}/pin`), {
            headers: { Authorization: accessToken },
        })
        expect(pinResponse.ok()).toBe(true)
        const pinsResponse = await page.request.get(apiUrl("/api/admin/pin"), {
            headers: { Authorization: accessToken },
        })
        expect(pinsResponse.ok()).toBe(true)
        const pins = await pinsResponse.json() as Pin[]
        const pin = pins.find(pin => pin.item.id === `post:${postId}`)
        if (!pin) throw new Error("The new post pin was not listed for administration.")
        const id = extractId(pin.id)
        if (!id) throw new Error("The new post pin did not return a valid ID.")
        pinId = id

        await page.goto("/feed/home")
        await expect(page.locator(".post.pinned").filter({ hasText: title })).toHaveCount(0)

        const activateResponse = await page.request.post(apiUrl(`/api/admin/pin/${pinId}/update`), {
            headers: { Authorization: accessToken },
            data: { active: true },
        })
        expect(activateResponse.ok()).toBe(true)

        await page.reload()
        const pinnedPost = page.locator(".post.pinned").filter({ hasText: title })
        await expect(pinnedPost).toBeVisible()
        await expect(pinnedPost.locator('[title="Pinned"] .fa-thumbtack')).toBeVisible()
    }
    finally {
        if (pinId) {
            await page.request.post(apiUrl(`/api/admin/pin/${pinId}/delete`), {
                headers: { Authorization: accessToken },
            })
        }
        if (postId) {
            await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: accessToken },
            })
        }
    }
})
