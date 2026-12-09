import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"

test.describe("feed scroll restoration", () => {
    test("restores the search feed scroll and loaded page after returning from a post", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        const marker = `feedScroll${uniqueTestId(12)}`
        const accessToken = authenticatedSession.accessToken
        const postIds: string[] = []
        const authors = Object.values(exampleServer.users)
            .filter(author => author.user.name.startsWith("Example"))
        const searchOffsets: string[] = []

        if (!authors.length) throw new Error("The shared example server has no post authors for scroll restoration.")

        await page.setViewportSize({ width: 1000, height: 600 })
        page.on("request", (request) => {
            const url = new URL(request.url())
            if (url.pathname === "/api/feed/search" && url.searchParams.get("text") === marker) {
                searchOffsets.push(url.searchParams.get("offset") ?? "0")
            }
        })

        try {
            for (let index = 0; index < 22; index++) {
                const author = authors[index % authors.length]!
                const response = await page.request.post(apiUrl("/api/post/add"), {
                    headers: { Authorization: author.accessToken },
                    data: {
                        title: `${marker} post ${index}`,
                        content: `Search scroll restoration fixture ${marker}`,
                        topics: [],
                        images: [],
                    },
                })
                if (!response.ok()) {
                    throw new Error(`Failed to create a search scroll post (${response.status()}): ${await response.text()}`)
                }

                const postId = extractId(await response.text())
                if (!postId) throw new Error("The search scroll post did not return an ID.")
                postIds.push(postId)
            }

            await page.goto("/feed/search")
            const textFilter = page.getByRole("searchbox", { name: "Filter Text" })
            const searchResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search" && url.searchParams.get("text") === marker
            })
            await textFilter.fill(marker)
            await page.getByRole("button", { name: "Search" }).click()
            const searchResponse = await searchResponsePromise
            expect(searchResponse.ok()).toBe(true)

            const results = page.locator(".feed-items .post.clickable")
            await expect(results).toHaveCount(20)
            const loadMoreResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search"
                    && url.searchParams.get("text") === marker
                    && url.searchParams.get("offset") === "20"
            })
            const [loadMoreResponse] = await Promise.all([
                loadMoreResponsePromise,
                page.getByRole("button", { name: "Load More" }).click(),
            ])
            expect(loadMoreResponse.ok()).toBe(true)
            await expect(results).toHaveCount(postIds.length)

            const scroller = page.locator("div.page.column.inline.f-1")
            const scrollTop = () => scroller.evaluate(element => element.scrollTop)
            await scroller.evaluate(element => element.scrollTop = 0)
            await expect.poll(() => scroller.evaluate(element => element.scrollHeight - element.clientHeight))
                .toBeGreaterThan(0)
            await scroller.hover()
            await page.mouse.wheel(0, 300)
            await expect.poll(scrollTop).toBeGreaterThan(0)

            const target = results.nth(6).getByRole("heading")
            await target.scrollIntoViewIfNeeded()
            const previousScroll = await scrollTop()
            expect(previousScroll).toBeGreaterThan(0)
            const searchUrl = page.url()
            await target.click()
            await expect(page).toHaveURL(/\/post\/[^/]+$/)
            await expect(page.locator("section.post")).toBeVisible()

            await page.goBack()
            await expect(page).toHaveURL(searchUrl)
            await expect(results).toHaveCount(postIds.length)
            await expect.poll(scrollTop).toBe(previousScroll)
            expect(searchOffsets).toEqual(["0", "20"])
        }
        finally {
            for (const postId of postIds) {
                const response = await databaseQuery(accessToken, `DELETE post:${postId};`)
                if (!response.ok()) {
                    throw new Error(`Failed to delete search scroll post ${postId} (${response.status()}).`)
                }
            }
        }
    })

    test("keeps search scroll and results scoped to each query", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        const firstMarker = `feedQuery${uniqueTestId(10)}First`
        const secondMarker = `feedQuery${uniqueTestId(10)}Second`
        const markers = [firstMarker, secondMarker]
        const accessToken = authenticatedSession.accessToken
        const postIds: string[] = []
        const authors = Object.values(exampleServer.users)
            .filter(author => author.user.name.startsWith("Example"))
        const searchOffsets = new Map<string, string[]>(markers.map(marker => [marker, []]))

        if (!authors.length) throw new Error("The shared example server has no post authors for query scoping.")

        await page.setViewportSize({ width: 1000, height: 600 })
        page.on("request", (request) => {
            const url = new URL(request.url())
            const marker = url.searchParams.get("text")
            if (url.pathname === "/api/feed/search" && marker && searchOffsets.has(marker)) {
                searchOffsets.get(marker)!.push(url.searchParams.get("offset") ?? "0")
            }
        })

        try {
            for (const marker of markers) {
                for (let index = 0; index < 6; index++) {
                    const author = authors[index % authors.length]!
                    const response = await page.request.post(apiUrl("/api/post/add"), {
                        headers: { Authorization: author.accessToken },
                        data: {
                            title: `${marker} post ${index}`,
                            content: `Query-scoped scroll fixture ${marker}`,
                            topics: [],
                            images: [],
                        },
                    })
                    if (!response.ok()) {
                        throw new Error(`Failed to create a query-scoped search post (${response.status()}): ${await response.text()}`)
                    }

                    const postId = extractId(await response.text())
                    if (!postId) throw new Error("The query-scoped search post did not return an ID.")
                    postIds.push(postId)
                }
            }

            await page.goto("/feed/search")
            const textFilter = page.getByRole("searchbox", { name: "Filter Text" })
            const searchButton = page.getByRole("button", { name: "Search" })
            const results = page.locator(".feed-items .post.clickable")
            const scroller = page.locator("div.page.column.inline.f-1")
            const scrollTop = () => scroller.evaluate(element => element.scrollTop)

            const firstResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search" && url.searchParams.get("text") === firstMarker
            })
            await textFilter.fill(firstMarker)
            await searchButton.click()
            const firstResponse = await firstResponsePromise
            expect(firstResponse.ok()).toBe(true)
            await expect(results).toHaveCount(6)
            const firstUrl = page.url()

            await scroller.hover()
            await page.mouse.wheel(0, 50)
            await expect.poll(scrollTop).toBeGreaterThan(0)

            const secondResponsePromise = page.waitForResponse((response) => {
                const url = new URL(response.url())
                return url.pathname === "/api/feed/search" && url.searchParams.get("text") === secondMarker
            })
            await textFilter.fill(secondMarker)
            await searchButton.scrollIntoViewIfNeeded()
            const firstScroll = await scrollTop()
            expect(firstScroll).toBeGreaterThan(0)
            await searchButton.click()
            const secondResponse = await secondResponsePromise
            expect(secondResponse.ok()).toBe(true)
            await expect(results).toHaveCount(6)
            await expect(page.locator(".feed-items")).toContainText(secondMarker)
            await expect(page.locator(".feed-items")).not.toContainText(firstMarker)
            await expect.poll(scrollTop).toBe(0)

            await page.goBack()
            await expect(page).toHaveURL(firstUrl)
            await expect(results).toHaveCount(6)
            await expect(page.locator(".feed-items")).toContainText(firstMarker)
            await expect(page.locator(".feed-items")).not.toContainText(secondMarker)
            await expect.poll(scrollTop).toBe(firstScroll)
            expect(searchOffsets.get(firstMarker)).toEqual(["0"])
            expect(searchOffsets.get(secondMarker)).toEqual(["0"])
        }
        finally {
            for (const postId of postIds) {
                const response = await databaseQuery(accessToken, `DELETE post:${postId};`)
                if (!response.ok()) {
                    throw new Error(`Failed to delete query-scoped search post ${postId} (${response.status()}).`)
                }
            }
        }
    })
})