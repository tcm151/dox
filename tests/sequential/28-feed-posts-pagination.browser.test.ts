import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import type { Page } from "../../shared/types"
import type { PostPreview } from "../../shared/types/previews"
import { uniqueTestId } from "../utils/test-data"

test("appends the next dedicated-feed page and hides load more at the end", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const marker = uniqueTestId()
    const titles = [`Feed continuation ${marker} first`, `Feed continuation ${marker} second`]
    const accessToken = authenticatedSession.accessToken
    const postIds: string[] = []
    const requests: { pageSize: number, offset: number }[] = []

    try {
        for (const title of titles) {
            const response = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: accessToken },
                data: { title, content: "A dedicated feed continuation fixture.", topics: [], images: [] },
            })
            expect(response.ok()).toBe(true)
            const postId = extractId(await response.text())
            if (!postId) throw new Error("The feed continuation post did not return an ID.")
            postIds.push(postId)
        }

        const listResponse = await page.request.get(apiUrl("/api/post?pageSize=50&sortBy=new"), {
            headers: { Authorization: accessToken },
        })
        expect(listResponse.ok()).toBe(true)
        const listPage = await listResponse.json() as Page<PostPreview>
        const firstPost = listPage.items.find(post => extractId(post.id) === postIds[0])
        const secondPost = listPage.items.find(post => extractId(post.id) === postIds[1])
        if (!firstPost || !secondPost) throw new Error("The feed continuation posts were missing from the first API page.")

        await page.goto("/feed/home")
        await page.route("**/api/post**", async (route) => {
            const url = new URL(route.request().url())
            if (url.pathname !== "/api/post") {
                await route.continue()
                return
            }

            const offset = Number(url.searchParams.get("offset") ?? 0)
            const pageSize = Number(url.searchParams.get("pageSize"))
            requests.push({ pageSize, offset })
            if (offset === 0) {
                await route.fulfill({
                    json: { items: [firstPost], pageSize: 1, offset, more: true },
                })
            }
            else if (offset === 1) {
                await route.fulfill({
                    json: { items: [secondPost], pageSize: 1, offset, more: false },
                })
            }
            else {
                await route.continue()
            }
        })

        await page.getByRole("link", { name: /Posts/ }).click()
        await expect(page).toHaveURL(/\/feed\/posts$/)
        await expect(page.getByText(titles[0]!, { exact: true })).toBeVisible()
        await expect(page.locator("ul.feed-items > li")).toHaveCount(1)
        await page.getByRole("button", { name: "Load More" }).click()
        await expect(page.getByText(titles[1]!, { exact: true })).toBeVisible()
        await expect(page.locator("ul.feed-items > li")).toHaveCount(2)
        await expect(page.getByRole("button", { name: "Load More" })).toHaveCount(0)
        expect(requests).toEqual([{ pageSize: 20, offset: 0 }, { pageSize: 1, offset: 1 }])
    }
    finally {
        for (const postId of postIds) {
            const response = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: accessToken },
            })
            expect(response.ok()).toBe(true)
        }
    }
})
