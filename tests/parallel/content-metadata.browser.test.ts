import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"

function getMetaContent(html: string, attribute: "name" | "property", value: string) {
    const tag = (html.match(/<meta\b[^>]*>/g) ?? [])
        .find(candidate => candidate.includes(`${attribute}="${value}"`))
    return tag ? /\bcontent="([^"]*)"/.exec(tag)?.[1] : undefined
}

function getCanonicalUrl(html: string) {
    const tag = (html.match(/<link\b[^>]*>/g) ?? [])
        .find(candidate => candidate.includes('rel="canonical"'))
    return tag ? /\bhref="([^"]*)"/.exec(tag)?.[1] : undefined
}

test("renders shared metadata in initial Post and Thread HTML", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const marker = uniqueTestId()
    const postTitle = `Shareable post ${marker}`
    const postContent = "A useful **plain-text** post excerpt."
    const threadContent = `A shareable thread ${marker}.`
    let postId: string | undefined
    let threadId: string | undefined

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: authenticatedSession.accessToken },
            data: { title: postTitle, content: postContent, topics: [], images: [] },
        })
        expect(postResponse.ok(), await postResponse.text()).toBe(true)
        postId = extractId(await postResponse.text())

        const threadResponse = await page.request.post(apiUrl("/api/thread/add"), {
            headers: { Authorization: authenticatedSession.accessToken },
            data: { content: threadContent, topics: [], images: [] },
        })
        expect(threadResponse.ok(), await threadResponse.text()).toBe(true)
        threadId = extractId(await threadResponse.text())

        const postPage = await page.request.get(apiUrl(`/post/${postId}?sessionToken=${marker}`))
        expect(postPage.ok(), await postPage.text()).toBe(true)
        const postHtml = await postPage.text()

        expect(getMetaContent(postHtml, "property", "og:title")).toBe(postTitle)
        expect(getMetaContent(postHtml, "name", "description")).toBe("A useful plain-text post excerpt.")
        expect(getMetaContent(postHtml, "name", "author")).toBe(authenticatedSession.user.name)
        const postCanonicalUrl = `https://forum.example.test/post/${postId}`
        expect(getMetaContent(postHtml, "property", "og:url")).toBe(postCanonicalUrl)
        expect(postCanonicalUrl).not.toContain(marker)
        expect(getMetaContent(postHtml, "name", "twitter:card")).toBe("summary")
        expect(getMetaContent(postHtml, "name", "twitter:image")).toBeUndefined()
        expect(getCanonicalUrl(postHtml)).toBe(postCanonicalUrl)

        const threadPage = await page.request.get(apiUrl(`/thread/${threadId}`))
        expect(threadPage.ok(), await threadPage.text()).toBe(true)
        const threadHtml = await threadPage.text()

        expect(getMetaContent(threadHtml, "property", "og:title")).toBe(`Thread by ${authenticatedSession.user.name}`)
        expect(getMetaContent(threadHtml, "property", "og:description")).toBe(threadContent)
        expect(getMetaContent(threadHtml, "name", "twitter:title")).toBe(`Thread by ${authenticatedSession.user.name}`)
        expect(getCanonicalUrl(threadHtml)).toBe(`https://forum.example.test/thread/${threadId}`)
    }
    finally {
        if (postId) {
            const response = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: authenticatedSession.accessToken },
            })
            expect(response.ok(), await response.text()).toBe(true)
        }
        if (threadId) {
            const response = await page.request.get(apiUrl(`/api/thread/${threadId}/delete`), {
                headers: { Authorization: authenticatedSession.accessToken },
            })
            expect(response.ok(), await response.text()).toBe(true)
        }
    }
})
