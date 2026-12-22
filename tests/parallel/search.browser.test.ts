import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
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
    await page.goto("/feed/home")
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
        await page.keyboard.press("Enter")
        await expect(page).toHaveURL(url => url.pathname === pathname && url.hash === hash)
        await expect(page.getByText("There is nothing here.", { exact: true })).toBeVisible()
        await page.goBack()
        await expect(page).toHaveURL(/\/feed\/search(?:\?.*)?$/)
    }
})

test.describe("search loading states", () => {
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
            await page.goto("/feed/home")
            await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Search" }).click()
            await firstRequestStarted
            const feedItems = page.locator(".feed-items")
            const empty = feedItems.locator(".empty-state:not([role])")
            await expect(feedItems.getByRole("status")).toBeVisible()
            await expect(empty).toBeHidden()

            releaseFirstResponse()
            const errorState = feedItems.getByRole("alert")
            const retry = errorState.getByRole("button", { name: "Retry", exact: true })
            await expect(retry).toBeVisible()
            await expect(page.locator(".hint.danger")).toBeVisible()

            await retry.click()
            await expect(empty).toBeVisible()
            await expect(errorState).toBeHidden()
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
            const dropdown = page.locator(".autocomplete").filter({ has: topic }).locator("aside")
            const status = dropdown.getByRole("status")
            await expect(status).toBeVisible()
            await expect(status).toContainText(/loading/i)

            releaseResponse()
            await expect(status).toContainText(/no matching/i)
            await expect(status).toBeVisible()
            await expect(dropdown.locator(".match.clickable")).toHaveCount(0)
        }
        finally {
            releaseResponse()
        }
    })
})

test("searches links and all types with collapsed advanced filters and URL history", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const marker = `searchlink${uniqueTestId()}`
    const topicId = `searchlink${uniqueTestId().replace(/[0-9]/g, "a").slice(0, 22)}`
    const postTopicId = `searchpost${uniqueTestId().replace(/[0-9]/g, "a")}`
    const accessToken = authenticatedSession.accessToken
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
                && Object.entries(params).every(([key, value]) => (url.searchParams.get(key) ?? "") === value)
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
        const results = page.locator(".feed-items")
        const linkCard = results.locator(".link-preview").filter({
            has: page.getByRole("link", { name: `Open link: ${marker} link`, exact: true }),
        })
        const postLink = results.getByRole("link", { name: `Open post: ${marker} post`, exact: true })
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
        await expect(linkCard).toBeVisible()
        await expect(postLink).toHaveCount(0)
        await topicFilter.focus()
        await expect(topicDropdown).toHaveCount(0)
        await topicFilter.fill(topicId.slice(0, 8))
        const topicSuggestion = page.locator(".autocomplete .match").filter({ hasText: topicId })
        await expect(topicSuggestion).toBeVisible()
        await topicFilter.blur()
        await expect(topicDropdown).toHaveCount(0)
        await topicFilter.focus()
        await expect(topicSuggestion).toBeVisible()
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

        const filterOnlyResponse = waitForSearch({ text: "", type: "link", topic: topicId, user: "TestAdmin" })
        await textFilter.fill("")
        await page.getByRole("button", { name: "Search" }).click()
        expect((await filterOnlyResponse).ok()).toBe(true)
        await expect.poll(() => new URL(page.url()).searchParams.has("text")).toBe(false)
        await expect(linkCard).toBeVisible()
        await expect(linkCard.locator("a.destination")).toHaveAccessibleName("127.0.0.1")

        await textFilter.fill(marker)
        await fromFilter.fill(today)
        await toFilter.fill(today)
        await page.getByRole("button", { name: "Search" }).click()

        await expect.poll(() => new URL(page.url()).searchParams.get("text")).toBe(marker)
        await expect.poll(() => new URL(page.url()).searchParams.get("type")).toBe("link")
        await expect.poll(() => new URL(page.url()).searchParams.get("topic")).toBe(topicId)
        await expect.poll(() => new URL(page.url()).searchParams.get("user")).toBe("TestAdmin")
        await expect.poll(() => new URL(page.url()).searchParams.get("from")).toBe(today)
        await expect.poll(() => new URL(page.url()).searchParams.get("to")).toBe(today)
        await expect(linkCard).toBeVisible()
        await expect(postLink).toHaveCount(0)
        const linkSearchUrl = page.url()

        await topicFilter.fill("")
        await typeFilter.selectOption("")
        await page.getByRole("button", { name: "Search" }).click()
        await expect.poll(() => new URL(page.url()).searchParams.has("type")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("topic")).toBe(false)
        await expect(linkCard).toBeVisible()
        await expect(postLink).toBeVisible()
        const allTypesUrl = page.url()

        await page.goBack()
        await expect(page).toHaveURL(linkSearchUrl)
        await expect(typeFilter).toHaveValue("link")
        await expect(topicFilter).toHaveValue(topicId)
        await expect(linkCard).toBeVisible()
        await expect(postLink).toHaveCount(0)

        await page.goForward()
        await expect(page).toHaveURL(allTypesUrl)
        await expect(typeFilter).toHaveValue("")
        await expect(topicFilter).toHaveValue("")
        await expect(linkCard).toBeVisible()
        await expect(postLink).toBeVisible()

        await page.goBack()
        await expect(page).toHaveURL(linkSearchUrl)
        await page.reload()
        await expect(advancedFilters).toHaveAttribute("aria-expanded", "false")
        await expect(typeFilter).toBeHidden()
        const clearFilters = page.getByRole("button", { name: "Clear Filters" })
        await expect(clearFilters).toBeVisible()
        await advancedFilters.click()
        await expect(typeFilter).toHaveValue("link")
        await expect(linkCard).toBeVisible()
        await expect(clearFilters).toBeVisible()
        await clearFilters.click()
        await expect.poll(() => new URL(page.url()).searchParams.has("type")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("topic")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("user")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("from")).toBe(false)
        await expect.poll(() => new URL(page.url()).searchParams.has("to")).toBe(false)
        await expect(textFilter).toHaveValue(marker)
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
