import { expect, test } from "../utils/browser-fixtures"
import type { Link } from "../../shared/types"
import type { LinkPreview, SearchResult } from "../../shared/types/previews"

test("loads recognized video players only after activation on link previews and detail pages", async ({ authenticatedPage: page }) => {
    const videoLinkId = "link:external-video-player"
    const videoLinkSlug = "external-video-player"
    const regularLinkId = "link:regular-link-player"
    const user = { id: "user:external-video-player", name: "Video Player", roles: [] }
    const common = {
        user,
        time: "2026-12-04T00:00:00.000Z",
        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        score: 0,
        visits: 0,
        topics: [],
        status: "active" as const,
        moderation: {},
    }
    const videoLink: Link = {
        ...common,
        id: videoLinkId,
        title: "Video link preview",
        description: "Video link description",
        url: "https://youtu.be/dQw4w9WgXcQ",
        preview: { imageUrl: "https://example.test/video-thumbnail.jpg" },
        tags: [],
        comments: [],
        edited: false,
    }
    const regularLink: LinkPreview = {
        ...common,
        id: regularLinkId,
        title: "Regular link preview",
        description: "Regular link description",
        url: "https://example.test/article",
        preview: {},
        tags: [],
        comments: [],
        edited: false,
    }

    await page.route(url => url.hostname === "www.youtube-nocookie.com", route => route.fulfill({
        status: 503,
        contentType: "text/html",
        body: "<!doctype html><title>player unavailable</title>",
    }))
    await page.route(url => url.pathname === "/api/feed/search", route => route.fulfill({
        json: {
            items: [
                { ...videoLink, search: { exact: true, score: 1 } },
                { ...regularLink, search: { exact: true, score: 1 } },
            ] satisfies SearchResult[],
            pageSize: 20,
            offset: 0,
            more: false,
        },
    }))
    await page.goto("/feed/search")

    const videoPreview = page.locator(".link-preview").filter({ hasText: "Video link preview" })
    const previewButton = videoPreview.getByRole("button", { name: "Load YouTube player" })
    await expect(previewButton).toBeVisible()
    await expect(videoPreview.locator("iframe")).toHaveCount(0)
    await expect(videoPreview.getByRole("link", { name: /youtu\.be/ })).toHaveAttribute("href", videoLink.url)
    await expect(page.locator(".link-preview").filter({ hasText: "Regular link preview" }).getByRole("button")).toHaveCount(0)

    await previewButton.focus()
    const previewResponse = page.waitForResponse(response => response.url().startsWith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"))
    await page.keyboard.press("Enter")
    expect((await previewResponse).status()).toBe(503)
    const previewFrame = videoPreview.locator("iframe")
    await expect(previewFrame).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1")
    await expect(videoPreview.getByRole("link", { name: /youtu\.be/ })).toHaveAttribute("href", videoLink.url)
    await expect(videoPreview.getByRole("link", { name: "Open original YouTube link if the player doesn't load" })).toHaveAttribute("href", videoLink.url)
    await expect(page).toHaveURL(/\/feed\/search(?:\?.*)?$/)

    await page.route(url => url.pathname === `/api/link/${videoLinkSlug}`, route => route.fulfill({ json: videoLink }))
    await page.route(url => url.pathname === `/api/link/${videoLinkSlug}/visit`, route => route.fulfill({ json: {} }))
    await page.getByRole("link", { name: `Open link: ${videoLink.title}` }).press("Enter")
    await expect(page).toHaveURL(`/link/${videoLinkSlug}`)

    const detailButton = page.getByRole("button", { name: "Load YouTube player" })
    await expect(detailButton).toBeVisible()
    await expect(page.locator(".link-detail iframe")).toHaveCount(0)
    await expect(page.locator(".link-detail a.destination")).toHaveAttribute("href", videoLink.url)
    await detailButton.focus()
    const detailResponse = page.waitForResponse(response => response.url().startsWith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"))
    await page.keyboard.press("Enter")
    expect((await detailResponse).status()).toBe(503)
    await expect(page.locator(".link-detail iframe")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1")
    await expect(page.locator(".link-detail a.destination")).toHaveAttribute("href", videoLink.url)
    await expect(page.getByRole("link", { name: "Open original YouTube link if the player doesn't load" })).toHaveAttribute("href", videoLink.url)
})
