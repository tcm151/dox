import { expect, it } from "vitest"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, Feed, Page, Post, Sortable } from "../../shared/types"
import type { SavedFeedInput } from "../../shared/types/requests"

const admin = await grabUser("admin")

it("enforces dedicated feed availability without blocking shared or aggregate reads", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsId = extractId(originalSettings.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const updateFeeds = (feeds: AppSettings["feeds"]) => admin.fetchRaw(
        `/api/admin/settings/${settingsId}/update`,
        { method: "POST", body: { ...originalSettings, feeds } },
    )
    const feedCases: { setting: keyof AppSettings["feeds"], route: string, apis: string[] }[] = [
        { setting: "discover", route: "/feed/home", apis: ["/api/feed/pinned", "/api/feed/popular", "/api/feed/following", "/api/feed/mutuals"] },
        { setting: "search", route: "/feed/search", apis: ["/api/feed/search?text=feedAvailability"] },
        { setting: "topics", route: "/feed/topics", apis: ["/api/feed/topics"] },
        { setting: "posts", route: "/feed/posts", apis: ["/api/post"] },
        { setting: "threads", route: "/feed/threads", apis: ["/api/thread"] },
        { setting: "images", route: "/feed/gallery", apis: ["/api/gallery"] },
        { setting: "audio", route: "/feed/recordings", apis: ["/api/recording"] },
        { setting: "links", route: "/feed/links", apis: [] },
    ]
    let postId: string | undefined

    try {
        const enabledFeeds = { ...originalSettings.feeds, ...Object.fromEntries(feedCases.map(({ setting }) => [setting, true])) }
        expectStatus(await updateFeeds(enabledFeeds), 200, "enable dedicated feeds")

        for (const { setting, route, apis } of feedCases) {
            const [routeResponse, apiResponses] = await Promise.all([
                fetch(route),
                Promise.all(apis.map(api => admin.fetchRaw(api))),
            ])
            expectStatus(routeResponse, 200, `enabled route ${route}`)
            for (const [index, response] of apiResponses.entries()) {
                expectStatus(response, 200, `enabled API ${apis[index]}`)
            }
        }

        for (const { setting, route, apis } of feedCases) {
            expectStatus(await updateFeeds({ ...enabledFeeds, [setting]: false }), 200, `disable feeds.${setting}`)
            const [routeResponse, disabledApiResponses] = await Promise.all([
                fetch(route),
                Promise.all(apis.map(api => admin.fetchRaw(api))),
            ])
            expectStatus(routeResponse, 404, `disabled route ${route}`)
            for (const [index, response] of disabledApiResponses.entries()) {
                expectStatus(response, 404, `disabled API ${apis[index]}`)
            }
            if (setting === "topics") {
                const [topicResponse, availableTopicsResponse] = await Promise.all([
                    admin.fetchRaw("/api/topic"),
                    admin.fetchRaw("/api/topic/available"),
                ])
                expectStatus(topicResponse, 200, "shared topic listing remains available")
                expectStatus(availableTopicsResponse, 200, "topic selection remains available")
            }
            if (setting === "links") {
                expectStatus(await admin.fetchRaw("/api/link"), 200, "general link listing remains unfiltered")
            }
        }

        const postResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: {
                title: `Disabled feed aggregate ${Date.now()}`,
                content: "This post remains visible in aggregate discovery.",
                topics: [],
                images: [],
            },
        })
        expectStatus(postResponse, 200)
        postId = extractId(postResponse._data!)
        expect(postId).toBeDefined()

        expectStatus(await updateFeeds({ ...originalSettings.feeds, discover: true, posts: false }), 200)
        const [dedicatedPostsResponse, postDetailResponse, aggregateFeed] = await Promise.all([
            admin.fetchRaw("/api/post"),
            admin.fetchRaw(`/api/post/${postId}`),
            admin.fetchRaw<Page<Sortable>>("/api/feed/popular?sortBy=new&pageSize=50"),
        ])
        expectStatus(dedicatedPostsResponse, 404, "dedicated post list is unavailable")
        expectStatus(postDetailResponse, 200, "post detail remains available")
        expectStatus(aggregateFeed, 200)
        expect(aggregateFeed._data?.items.some(item => item.id === `post:${postId}`)).toBe(true)
    }
    finally {
        try {
            if (postId) {
                expectStatus(await admin.fetchRaw(`/api/post/${postId}/delete`), 200, "delete test post")
            }
        }
        finally {
            expectStatus(await updateFeeds(originalSettings.feeds), 200, "restore app feed settings")
        }
    }
}, 60_000)

it("enforces saved feed availability across pages and APIs", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsId = extractId(originalSettings.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const updateSavedFeeds = (enabled: boolean) => admin.fetchRaw(
        `/api/admin/settings/${settingsId}/update`,
        {
            method: "POST",
            body: {
                ...originalSettings,
                feeds: { ...originalSettings.feeds, saved: enabled },
            },
        },
    )
    const input: SavedFeedInput = {
        name: `Saved feed availability ${Date.now()}`,
        description: "Availability test.",
        users: [],
        topics: [],
        types: ["post"],
        mode: "any",
        sort: "hot",
        visibility: "private",
    }
    let feedId: string | undefined

    try {
        expectStatus(await updateSavedFeeds(true), 200, "enable saved feeds")
        const createResponse = await admin.fetchRaw<Feed>("/api/feed/add", {
            method: "POST",
            body: input,
        })
        expectStatus(createResponse, 200, "create a saved feed")
        feedId = extractId(createResponse._data!.id)
        if (!feedId) throw new Error("Created feed has no ID.")

        for (const route of ["/feeds/saved", "/feeds/builder"]) {
            expectStatus(await fetch(route), 200, `enabled route ${route}`)
        }
        expectStatus(await admin.fetchRaw("/api/feed"), 200, "enabled saved feed API")

        expectStatus(await updateSavedFeeds(false), 200, "disable saved feeds")
        for (const route of ["/feeds/saved", "/feeds/builder", `/feeds/${feedId}`]) {
            expectStatus(await fetch(route), 404, `disabled route ${route}`)
        }

        const responses = await Promise.all([
            admin.fetchRaw("/api/feed"),
            admin.fetchRaw("/api/feed/add", { method: "POST", body: input }),
            admin.fetchRaw(`/api/feed/${feedId}`),
            admin.fetchRaw(`/api/feed/${feedId}/update`, { method: "POST", body: input }),
            admin.fetchRaw(`/api/feed/${feedId}/delete`, { method: "POST" }),
            admin.fetchRaw(`/api/feed/${feedId}/items`),
        ])
        for (const [index, response] of responses.entries()) {
            expectStatus(response, 404, `disabled saved feed API ${index + 1}`)
        }
    }
    finally {
        try {
            if (feedId) {
                await admin.query(`DELETE feed:${feedId};`)
            }
        }
        finally {
            expectStatus(await updateSavedFeeds(originalSettings.feeds.saved), 200, "restore saved feed setting")
        }
    }
}, 60_000)
