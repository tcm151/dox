import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import type { Topic } from "../../shared/types"
import type { SearchResult } from "../../shared/types/previews"

test("provides keyboard-accessible detail links for each content preview", async ({ authenticatedPage: page }) => {
    const user = { id: "user:keyboard-preview", name: "Keyboard Preview", roles: [] }
    const votes = { positive: [], misleading: [], negative: [], awards: [], saves: [] }
    const common = {
        user,
        time: "2026-12-04T00:00:00.000Z",
        votes,
        score: 0,
        visits: 0,
        topics: [],
        status: "active" as const,
        moderation: {},
        search: { exact: true, score: 1 },
    }
    const results: SearchResult[] = [
        {
            ...common,
            id: "post:keyboard-preview-post",
            title: "Keyboard preview post",
            content: "Post preview content",
            tags: [],
            comments: [],
            images: [],
            edited: false,
        },
        {
            ...common,
            id: "link:keyboard-preview-link",
            title: "Keyboard preview link",
            description: "Link preview content",
            url: "https://example.test/",
            preview: {},
            tags: [],
            comments: [],
            edited: false,
        },
        {
            ...common,
            id: "thread:keyboard-preview-thread",
            content: "Thread preview content",
            tags: [],
            images: [],
            replies: [],
            edited: false,
        },
        {
            ...common,
            id: "gallery:keyboard-preview-gallery",
            title: "Keyboard preview gallery",
            description: "Gallery preview content",
            tags: [],
            images: [],
            comments: [],
            edited: false,
        },
        {
            ...common,
            id: "recording:keyboard-preview-recording",
            title: "Keyboard preview recording",
            description: "Recording preview content",
            tags: [],
            edited: false,
        },
        {
            id: "comment:keyboard-preview-comment",
            votes,
            user,
            tags: [],
            context: {
                id: "post:keyboard-preview-parent",
                title: "Keyboard preview parent",
                description: "",
                tags: [],
            },
            content: "Search comment preview content",
            time: "2026-12-04T00:00:00.000Z",
            edited: false,
            moderation: {},
            search: { exact: true, score: 1 },
        },
    ]

    await page.route(url => url.pathname === "/api/feed/search", route => route.fulfill({
        json: { items: results, pageSize: 20, offset: 0, more: false },
    }))
    await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Search", exact: true }).click()

    const links = [
        { name: "Open post: Keyboard preview post", pathname: "/post/keyboard-preview-post" },
        { name: "Open link: Keyboard preview link", pathname: "/link/keyboard-preview-link" },
        { name: "Open thread by Keyboard Preview", pathname: "/thread/keyboard-preview-thread" },
        { name: "Open gallery: Keyboard preview gallery", pathname: "/gallery/keyboard-preview-gallery" },
        { name: "Open recording: Keyboard preview recording", pathname: "/recording/keyboard-preview-recording" },
        {
            name: "Open comment on: Keyboard preview parent",
            pathname: "/post/keyboard-preview-parent",
            hash: "#comment%3Akeyboard-preview-comment",
        },
    ]

    for (const { name, pathname, hash = "" } of links) {
        const link = page.getByRole("link", { name, exact: true })
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute("href", `${pathname}${hash}`)
        let focusedByKeyboard = await link.evaluate(element => element.matches(":focus-visible"))
        for (let attempt = 0; attempt < 100 && !focusedByKeyboard; attempt++) {
            await page.keyboard.press("Tab")
            focusedByKeyboard = await link.evaluate(element => element.matches(":focus-visible"))
        }
        expect(focusedByKeyboard).toBe(true)
        await expect(link).toBeFocused()
        await expect(link).toHaveCSS("pointer-events", "none")
        await expect(link).toHaveCSS("outline-style", "solid")
        await page.keyboard.press("Enter")
        await expect(page).toHaveURL(url => url.pathname === pathname && url.hash === hash)
        await page.goBack()
        await expect(page).toHaveURL(/\/feed\/search(?:\?.*)?$/)
    }
})

test("shows a delayed initial search failure and allows retry", async ({ authenticatedPage: page }) => {
    let attempts = 0
    let signalFirstRequest = () => {}
    let releaseFirstResponse = () => {}
    const firstRequestStarted = new Promise<void>(resolve => { signalFirstRequest = resolve })
    const firstResponseGate = new Promise<void>(resolve => { releaseFirstResponse = resolve })

    await page.route(url => url.pathname === "/api/feed/search", async (route) => {
        attempts++
        if (attempts === 1) {
            signalFirstRequest()
            await firstResponseGate
            await route.fulfill({
                status: 400,
                contentType: "application/json",
                headers: { "x-request-id": "feed-search-initial-failure" },
                body: JSON.stringify({ statusCode: 400, statusMessage: "Simulated search failure" }),
            })
            return
        }

        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ items: [], pageSize: 20, offset: 0, more: false }),
        })
    })

    try {
        await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Search" }).click()
        await firstRequestStarted
        await expect(page.locator(".feed-items").getByRole("status")).toHaveText("Loading feed...")
        await expect(page.locator(".feed-items").getByText("There is nothing here currently.")).toHaveCount(0)

        releaseFirstResponse()
        const errorState = page.locator(".feed-items").getByRole("alert")
        await expect(errorState).toContainText("Unable to load this feed.")
        await expect(errorState.getByRole("button", { name: "Retry" })).toBeVisible()
        await expect(page.locator(".hint.danger")).toBeVisible()

        await errorState.getByRole("button", { name: "Retry" }).click()
        await expect(page.getByText("There is nothing here currently.", { exact: true })).toBeVisible()
        expect(attempts).toBe(2)
    }
    finally {
        releaseFirstResponse()
    }
})

test("shows autocomplete loading and empty states", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    let signalRequest = () => {}
    let releaseResponse = () => {}
    const requestStarted = new Promise<void>(resolve => { signalRequest = resolve })
    const responseGate = new Promise<void>(resolve => { releaseResponse = resolve })
    await page.route(url => url.pathname === "/api/topic/available", async route => {
        signalRequest()
        await responseGate
        await route.fulfill({ json: [] })
    })

    try {
        await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Search" }).click()
        await page.getByRole("button", { name: "Advanced Filters" }).click()
        const topic = page.locator("input#search-topic")
        await requestStarted
        await topic.fill("no-matching-topic")
        await expect(page.getByText("Loading options...", { exact: true })).toBeVisible()

        releaseResponse()
        await expect(page.getByText("No matching results.", { exact: true })).toBeVisible()
    }
    finally {
        releaseResponse()
    }
})

test("searches links and all types with collapsed advanced filters and URL history", async ({ authenticatedPage: page }) => {
    const marker = `searchlink${Date.now().toString(36)}`
    const topicId = `searchlink${Date.now().toString(36).replace(/\d/g, "a")}`
    const postTopicId = `searchpost${Date.now().toString(36).replace(/\d/g, "a")}`
    const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
    let postId: string | undefined
    let linkId: string | undefined

    try {
        const postResponse = await page.request.post(apiUrl("/api/post/add"), {
            headers: { Authorization: accessToken },
            data: {
                title: `${marker} post`,
                content: `Unique browser search marker ${marker}`,
                topics: [`topic:${postTopicId}`],
                images: [],
            },
        })
        if (!postResponse.ok()) {
            throw new Error(`Failed to create a browser search post (${postResponse.status()}): ${await postResponse.text()}`)
        }
        postId = extractId(await postResponse.text())
        if (!postId) throw new Error("The browser search post did not return an ID.")

        const linkResponse = await page.request.post(apiUrl("/api/link/add"), {
            headers: { Authorization: accessToken },
            data: {
                title: `${marker} link`,
                description: `Unique link description ${marker}`,
                url: "http://127.0.0.1/search-link-test",
                topics: [`topic:${topicId}`],
            },
        })
        if (!linkResponse.ok()) {
            throw new Error(`Failed to create a browser search link (${linkResponse.status()}): ${await linkResponse.text()}`)
        }
        linkId = extractId(await linkResponse.text())
        if (!linkId) throw new Error("The browser search link did not return an ID.")

        await expect.poll(async () => {
            const availableResponse = await page.request.get(apiUrl("/api/topic/available"))
            if (!availableResponse.ok()) {
                throw new Error(`Failed to load available topics (${availableResponse.status()}).`)
            }
            const availableTopics = await availableResponse.json() as Pick<Topic, "id" | "score">[]
            return availableTopics.some(topic => extractId(topic.id) === topicId)
        }).toBe(true)

        const today = new Date().toISOString().slice(0, 10)
        let searchRequests = 0
        page.on("request", request => {
            if (new URL(request.url()).pathname === "/api/feed/search") searchRequests++
        })
        const waitForSearch = (params: Record<string, string>) => page.waitForResponse((response) => {
            const url = new URL(response.url())
            return url.pathname === "/api/feed/search"
                && Object.entries(params).every(([key, value]) => url.searchParams.get(key) === value)
        })
        const initialSearchResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/feed/search")
        await page.goto("/feed/search")
        await initialSearchResponse
        const advancedFilters = page.locator("form button[aria-expanded]")
        const typeFilter = page.locator("select#search-type")
        const topicFilter = page.locator("input#search-topic")
        const topicDropdown = page.locator(".autocomplete:has(input#search-topic) > aside")
        const authorFilter = page.locator("input#search-user")
        const fromFilter = page.locator("input#search-from")
        const toFilter = page.locator("input#search-to")
        await expect(advancedFilters).toHaveAccessibleName("Advanced Filters")
        await expect(advancedFilters).toHaveAttribute("aria-expanded", "false")
        await expect(typeFilter).toBeHidden()
        await advancedFilters.click()
        await expect(advancedFilters).toHaveAttribute("aria-expanded", "true")
        await expect(typeFilter).toHaveAccessibleName("Type")
        await expect(topicFilter).toHaveAccessibleName("Topic")
        await expect(authorFilter).toHaveAccessibleName("Author")
        await expect(fromFilter).toHaveAccessibleName("From")
        await expect(toFilter).toHaveAccessibleName("To")

        const textFilter = page.getByRole("searchbox", { name: "Filter Text" })
        const initialRequestCount = searchRequests
        await textFilter.fill(marker)
        expect(searchRequests).toBe(initialRequestCount)
        const textSearchResponse = waitForSearch({ text: marker })
        await textFilter.press("Tab")
        await textSearchResponse
        await expect.poll(() => searchRequests).toBe(initialRequestCount + 1)
        await expect.poll(() => new URL(page.url()).searchParams.get("text")).toBe(marker)
        const typeSearchResponse = waitForSearch({ text: marker, type: "link" })
        await typeFilter.selectOption("link")
        await typeSearchResponse
        await expect.poll(() => new URL(page.url()).searchParams.get("type")).toBe("link")
        await topicFilter.focus()
        await expect(topicDropdown).toHaveCount(0)
        await topicFilter.fill(topicId.slice(0, 8))
        const topicSuggestion = page.locator(".autocomplete .match").filter({ hasText: topicId })
        await expect(topicSuggestion).toBeVisible()
        await topicFilter.blur()
        await expect(topicDropdown).toHaveCount(0)
        await topicFilter.focus()
        await expect(topicSuggestion).toBeVisible()
        await expect(topicDropdown).toHaveCSS("z-index", "1")
        await page.getByRole("button", { name: "Search" }).click()
        await expect.poll(() => new URL(page.url()).searchParams.has("topic")).toBe(false)

        await topicFilter.fill(topicId)
        const topicSearchResponse = waitForSearch({ text: marker, type: "link", topic: topicId })
        await page.locator(".autocomplete .match").filter({ hasText: topicId }).click()
        await topicSearchResponse
        await expect(topicFilter).toHaveValue(topicId)
        await expect(page.locator(".autocomplete .match")).toHaveCount(0)
        await expect(authorFilter).toHaveAttribute("type", "search")
        await authorFilter.fill("testad")
        const authorSuggestion = page.locator(".autocomplete").filter({ has: authorFilter }).locator(".match").filter({ hasText: "TestAdmin" })
        await expect(authorSuggestion).toBeVisible()
        await authorFilter.blur()
        await expect(authorSuggestion).toHaveCount(0)
        await authorFilter.focus()
        await expect(authorSuggestion).toBeVisible()
        const authorSearchResponse = waitForSearch({ text: marker, type: "link", topic: topicId, user: "TestAdmin" })
        await authorSuggestion.click()
        await authorSearchResponse
        await expect(authorFilter).toHaveValue("TestAdmin")

        await textFilter.fill("")
        await page.getByRole("button", { name: "Search" }).click()
        await expect.poll(() => new URL(page.url()).searchParams.has("text")).toBe(false)
        await expect(page.locator(".feed-items .link-preview")).toHaveCount(1)
        await expect(page.locator(".feed-items").getByText(`${marker} link`, { exact: true })).toBeVisible()
        await expect(page.locator(".feed-items a.destination")).toHaveAccessibleName("127.0.0.1")

        await fromFilter.fill(today)
        await toFilter.fill(today)
        await page.getByRole("button", { name: "Search" }).click()

        await expect.poll(() => new URL(page.url()).searchParams.get("type")).toBe("link")
        await expect.poll(() => new URL(page.url()).searchParams.get("topic")).toBe(topicId)
        await expect.poll(() => new URL(page.url()).searchParams.get("user")).toBe("TestAdmin")
        await expect.poll(() => new URL(page.url()).searchParams.get("from")).toBe(today)
        await expect.poll(() => new URL(page.url()).searchParams.get("to")).toBe(today)
        await expect(page.locator(".feed-items .link-preview")).toHaveCount(1)
        await expect(page.locator(".feed-items").getByText(`${marker} link`, { exact: true })).toBeVisible()
        await expect(page.locator(".feed-items .post.clickable")).toHaveCount(0)
        const linkSearchUrl = page.url()

        await typeFilter.selectOption("")
        await topicFilter.fill("")
        await page.getByRole("button", { name: "Search" }).click()
        await expect.poll(() => new URL(page.url()).searchParams.has("type")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("topic")).toBe(false)
        await expect(page.locator(".feed-items .link-preview")).toHaveCount(1)
        await expect(page.locator(".feed-items .post.clickable")).toHaveCount(1)
        const allTypesUrl = page.url()

        await page.goBack()
        await expect(page).toHaveURL(linkSearchUrl)
        await expect(typeFilter).toHaveValue("link")
        await expect(topicFilter).toHaveValue(topicId)
        await expect(page.locator(".feed-items .link-preview")).toHaveCount(1)

        await page.goForward()
        await expect(page).toHaveURL(allTypesUrl)
        await expect(typeFilter).toHaveValue("")
        await expect(topicFilter).toHaveValue("")
        await expect(page.locator(".feed-items .link-preview")).toHaveCount(1)
        await expect(page.locator(".feed-items .post.clickable")).toHaveCount(1)

        await page.goBack()
        await expect(page).toHaveURL(linkSearchUrl)
        await page.reload()
        await expect(advancedFilters).toHaveAttribute("aria-expanded", "false")
        await expect(typeFilter).toBeHidden()
        const clearFilters = page.getByRole("button", { name: "Clear Filters" })
        await expect(clearFilters).toBeVisible()
        await advancedFilters.click()
        await expect(typeFilter).toHaveValue("link")
        await expect(page.locator(".feed-items .link-preview")).toHaveCount(1)
        await expect(clearFilters).toBeVisible()
        await page.getByRole("searchbox", { name: "Filter Text" }).fill(marker)
        await clearFilters.click()
        await expect.poll(() => new URL(page.url()).searchParams.has("type")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("topic")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("user")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("from")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("to")).toBe(false)
        await expect(page.getByRole("searchbox", { name: "Filter Text" })).toHaveValue(marker)
        await expect(topicFilter).toHaveValue("")
        await expect(authorFilter).toHaveValue("")
    }
    finally {
        if (linkId) {
            const response = await page.request.get(apiUrl(`/api/link/${linkId}/delete`), {
                headers: { Authorization: accessToken },
                timeout: 5_000,
            })
            if (!response.ok()) {
                throw new Error(`Failed to delete test link (${response.status()}): ${await response.text()}`)
            }
        }
        if (postId) {
            const response = await page.request.get(apiUrl(`/api/post/${postId}/delete`), {
                headers: { Authorization: accessToken },
                timeout: 5_000,
            })
            if (!response.ok()) {
                throw new Error(`Failed to delete test post (${response.status()}): ${await response.text()}`)
            }
        }
    }
})

// test("keeps search filters in the URL and restores feed scroll when returning from a result", async ({ authenticatedPage: page, exampleServer }) => {
//     const marker = `searchscroll${Date.now().toString(36)}`
//     const topicId = `scrolltopic${Date.now().toString(36)}`
//     const accessToken = await page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
//     const postIds: string[] = []
//     const authors = Object.values(exampleServer.users).filter(author => author.user.name.startsWith("Example")).slice(0, 6)

//     await page.setViewportSize({ width: 1000, height: 600 })
//     await page.emulateMedia({ reducedMotion: "reduce" })

//     try {
//         for (const [index, author] of authors.entries()) {
//             const response = await page.request.post("/api/post/add", {
//                 headers: { Authorization: author.accessToken },
//                 data: {
//                     title: `${marker} post ${index}`,
//                     content: `Unique browser search marker ${marker}`,
//                     topics: [`topic:${topicId}`],
//                     images: [],
//                 },
//             })
//             if (!response.ok()) throw new Error(`Failed to create a browser search post (${response.status()}): ${await response.text()}`)
//             const postId = extractId((await response.json() as Post).id)
//             if (!postId) throw new Error("The browser search post did not return an ID.")
//             postIds.push(postId)
//         }

//         const today = new Date().toISOString().slice(0, 10)
//         await page.goto("/feed/search")
//         const advancedFilters = page.locator(".field.row > button").last()
//         await expect(advancedFilters).toHaveAttribute("aria-expanded", "false")
//         await advancedFilters.click()
//         const searchInput = page.getByRole("searchbox", { name: "Search..." })
//         await searchInput.fill(marker)
//         await page.getByLabel("Type").selectOption("post")
//         await expect(page.getByLabel("Topic").locator(`option[value="${topicId}"]`)).toBeAttached()
//         await page.getByLabel("Topic").selectOption(topicId)
//         await page.getByLabel("Author").fill("Example")
//         await page.getByLabel("From", { exact: true }).fill(today)
//         await page.getByLabel("To", { exact: true }).fill(today)
//         await page.getByRole("button", { name: "Search" }).click()

//         await expect.poll(() => new URL(page.url()).searchParams.get("type")).toBe("post")
//         await expect.poll(() => new URL(page.url()).searchParams.get("topic")).toBe(topicId)
//         await expect.poll(() => new URL(page.url()).searchParams.get("user")).toBe("Example")
//         await expect.poll(() => new URL(page.url()).searchParams.get("from")).toBe(today)
//         await expect.poll(() => new URL(page.url()).searchParams.get("to")).toBe(today)

//         const results = page.locator(".feed-items .feed-item")
//         const scroller = page.locator("article.feed > section.page")
//         const scrollTop = () => scroller.evaluate(element => element.scrollTop)
//         const searchUrl = page.url()
//         await expect(results).toHaveCount(postIds.length)
//         await expect.poll(() => scroller.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0)
//         const bounds = await scroller.boundingBox()
//         if (!bounds) throw new Error("The feed scroller has no visible bounds.")
//         await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
//         await page.mouse.wheel(0, 300)
//         await expect.poll(scrollTop).toBeGreaterThan(0)

//         const headings = results.getByRole("heading", { name: new RegExp(marker) })
//         const target = await headings.evaluateAll(items => {
//             for (const item of items) {
//                 const bounds = item.getBoundingClientRect()
//                 const x = bounds.left + bounds.width / 2
//                 const y = bounds.top + bounds.height / 2
//                 if (item.contains(document.elementFromPoint(x, y))) return { x, y }
//             }
//         })
//         if (!target) throw new Error("No search result can be clicked without scrolling.")
//         const previousScroll = await scrollTop()
//         await page.mouse.click(target.x, target.y)
//         await expect(page).toHaveURL(/\/post\/[^/]+$/)
//         await expect(page.locator("section.post")).toBeVisible()

//         await page.goBack()
//         await expect(page).toHaveURL(searchUrl)
//         await expect(results).toHaveCount(postIds.length)
//         await expect.poll(scrollTop).toBe(previousScroll)

//         await page.goForward()
//         await expect(page).toHaveURL(/\/post\/[^/]+$/)
//         await expect(page.locator("section.post")).toBeVisible()
//         await page.goBack()
//         await expect(page).toHaveURL(searchUrl)
//         await expect(results).toHaveCount(postIds.length)
//         await expect.poll(scrollTop).toBe(previousScroll)

//         await page.reload()
//         await expect(searchInput).toHaveValue(marker)
//         await advancedFilters.click()
//         await expect(page.getByLabel("Type")).toHaveValue("post")
//         await expect(page.getByLabel("Topic")).toHaveValue(topicId)
//         await expect(page.getByLabel("Author")).toHaveValue("Example")
//         await expect(page.getByLabel("From", { exact: true })).toHaveValue(today)
//         await expect(page.getByLabel("To", { exact: true })).toHaveValue(today)
//         await expect(results).toHaveCount(postIds.length)
//     }
//     finally {
//         for (const postId of postIds) {
//             const response = await page.request.get(`/api/post/${postId}/delete`, { headers: { Authorization: accessToken } })
//             expect(response.ok()).toBe(true)
//         }
//     }
// })

test("names the advanced filters toggle and expands it with the keyboard", async ({ page }) => {
    await page.goto("/feed/search")

    const filtersToggle = page.getByRole("button", { name: "Advanced Filters" })
    const typeFilter = page.locator("select#search-type")
    await expect(filtersToggle).toHaveAccessibleName("Advanced Filters")
    await expect(filtersToggle).toHaveAttribute("aria-expanded", "false")
    await filtersToggle.focus()
    await page.keyboard.press("Space")
    await expect(filtersToggle).toHaveAttribute("aria-expanded", "true")
    await expect(typeFilter).toBeVisible()
    await expect(typeFilter).toHaveAccessibleName("Type")
})
