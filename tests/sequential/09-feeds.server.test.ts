import { beforeAll, describe, expect, it } from "vitest"
import { expectStatus, fetch, grabExampleData, grabUser } from "../utils/test-server"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, Feed, Page, Gallery, Post, Recording, Sortable, Thread, Topic } from "../../shared/types"
import type { AlertPreview, PostPreview } from "../../shared/types/previews"
import type { SavedFeedInput } from "../../shared/types/requests"
import { test as itWithSettings } from "../utils/vitest-fixtures"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const exampleData = await grabExampleData("default")

it("lists all representative seeded posts", async () => {
    const page = await admin.fetch<Page<PostPreview>>("/api/post?sortBy=new")
    const listedPostIds = new Set(page.items.map(post => post.id))

    expect(exampleData.posts.every(postId => listedPostIds.has(postId))).toBe(true)
})

it("lists topic followers and removes alerts after unfollowing or deleting the topic", async () => {
    const topicId = `topicFollowers${uniqueTestId(12)}`
    const topicRecord = `topic:${topicId}`
    const getAlerts = async () => (await admin.fetch<AlertPreview[]>("/api/profile/alert")).map(alert => alert.target.id)
    let topicCreated = false

    try {
        await admin.query(`CREATE ONLY ${topicRecord};`)
        topicCreated = true

        const addAlert = () => admin.fetchRaw("/api/profile/alert/add", { method: "POST", body: { target: topicRecord } })
        expectStatus(await addAlert(), 403)
        expectStatus(await admin.fetchRaw(`/api/topic/${topicId}/follow`), 200)
        const followers = await admin.fetch<Array<{ id: string }>>(`/api/topic/${topicId}/followers`)
        expect(followers.map(user => user.id)).toContain(admin.user.id)
        expect(await getAlerts()).not.toContain(topicRecord)
        expectStatus(await addAlert(), 200)
        expect(await getAlerts()).toContain(topicRecord)

        expectStatus(await admin.fetchRaw(`/api/topic/${topicId}/unfollow`), 200)
        const unfollowed = await admin.fetch<Array<{ id: string }>>(`/api/topic/${topicId}/followers`)
        expect(unfollowed.map(user => user.id)).not.toContain(admin.user.id)
        expect(await getAlerts()).not.toContain(topicRecord)

        await admin.query(`CREATE alert SET user = ${admin.user.id}, target = ${topicRecord};`)
        expect(await getAlerts()).toContain(topicRecord)
        await admin.query(`DELETE ${topicRecord};`)
        const [remainingAlerts] = await admin.query<string[][]>(`SELECT VALUE id FROM alert WHERE target = ${topicRecord};`)
        expect(remainingAlerts).toEqual([])
        expect(await getAlerts()).not.toContain(topicRecord)
    }
    finally {
        if (topicCreated) {
            await admin.query(`
                UPDATE ${admin.user.id} SET topics = array::difference(topics, [${topicRecord}]);
                DELETE alert WHERE target = ${topicRecord};
                DELETE ${topicRecord};
            `)
        }
    }
})

itWithSettings("paginates popular feed results for each sort mode", async ({ appSettings }) => {
    expectStatus(await appSettings.update({
        ...appSettings.original,
        threads: { ...appSettings.original.threads, enabled: true },
    }), 200, "enable threads for feed pagination test")

    const postIds: string[] = []
    const sourceScores = new Map<string, number>()
    const topicId = `feedPagination${uniqueTestId(12)}`
    const recordingSuffix = uniqueTestId(12)
    const audioMediaId = `media:feedPaginationAudio${recordingSuffix}`
    const recordingId = `recording:feedPaginationAudio${recordingSuffix}`
    let topicFollowed = false
    let threadId: string | undefined
    let imageId: string | undefined
    let galleryId: string | undefined

    try {
        for (let index = 0; index < 6; index++) {
            const response = await admin.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: {
                    title: `Feed pagination test ${uniqueTestId()} ${index}`,
                    content: "Created by the isolated feed pagination test.",
                    topics: [`topic:${topicId}`],
                    images: [],
                },
            })
            expectStatus(response, 200)
            const postId = extractId(response._data!)
            expect(postId).toBeDefined()
            const post = await admin.fetch<Post>(`/api/post/${postId}`)
            expect(Number.isFinite(post.score)).toBe(true)
            postIds.push(postId!)
            sourceScores.set(`post:${postId}`, post.score)

            if (index === 0) {
                const topicPosts = await admin.query<Array<Array<string[]>>>(`SELECT VALUE posts FROM topic:${topicId};`)
                expect(topicPosts[0]?.[0]).toContain(`post:${postId}`)

                const topic = await admin.fetch<Topic>(`/api/topic/${topicId}`)
                const topicSettingsResponse = await admin.fetchRaw(`/api/topic/${topicId}/update`, {
                    method: "POST",
                    body: {
                        description: topic.description ?? "",
                        moderation: { ...topic.moderation, maxPostInterval: 0 },
                        rules: topic.rules ?? "",
                    },
                })
                expectStatus(topicSettingsResponse, 200, "disable feed fixture topic cooldown")
            }
        }

        const threadResponse = await admin.fetchRaw<Thread["id"]>("/api/thread/add", {
            method: "POST",
            body: {
                content: "Created by the isolated feed pagination test.",
                topics: [`topic:${topicId}`],
                images: [],
            },
        })
        expectStatus(threadResponse, 200)
        threadId = extractId(threadResponse._data!)
        expect(threadId).toBeDefined()
        const thread = await admin.fetch<Thread>(`/api/thread/${threadId}`)
        expect(Number.isFinite(thread.score)).toBe(true)
        sourceScores.set(`thread:${threadId}`, thread.score)

        imageId = `feedPagination${uniqueTestId(12)}`
        await admin.query(`CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)

        const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: {
                images: [`media:${imageId}`],
                title: "Mixed feed gallery",
                description: "Created by the mixed-feed pagination test.",
                topics: [`topic:${topicId}`],
            },
        })
        expectStatus(publishResponse, 200)

        const galleryResponse = await fetch("/api/gallery")
        expectStatus(galleryResponse, 200)
        const galleryPage = await galleryResponse.json() as Page<Gallery>
        const publishedGallery = galleryPage.items.find(gallery => gallery.images.some(image => image.id === `media:${imageId}`))
        expect(publishedGallery).toBeDefined()
        galleryId = extractId(publishedGallery!.id)
        expect(Number.isFinite(publishedGallery!.score)).toBe(true)
        sourceScores.set(`gallery:${galleryId}`, publishedGallery!.score)

        await admin.query(`
            CREATE ONLY ${audioMediaId} SET
                user = ${admin.user.id},
                category = "audio",
                type = "mp3",
                origin = "https://example.invalid",
                tokens = 0,
                status = "active",
                description = "",
                visits = 1;
            CREATE ONLY ${recordingId} SET
                user = ${admin.user.id},
                media = ${audioMediaId},
                title = "Mixed feed recording",
                description = "Created by the mixed-feed pagination test.",
                topics = [topic:${topicId}],
                votes.positive = [],
                votes.misleading = [],
                votes.negative = [];
        `)
        const recording = await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)
        sourceScores.set(recordingId, recording.score)

        const followTopicResponse = await admin.fetchRaw(`/api/topic/${topicId}/follow`)
        expectStatus(followTopicResponse, 200)
        topicFollowed = true

        const expectedSourceIds = [
            ...postIds.map(id => `post:${id}`),
            `thread:${threadId}`,
            `gallery:${galleryId}`,
            recordingId,
        ]
        const feedScores = await admin.query<Array<Array<{ sourceId: string; score: number }>>>(
            `SELECT sourceId, score FROM discover WHERE sourceId IN [${expectedSourceIds.join(", ")}];`,
        )
        const feedScoreRows = feedScores[0] ?? []
        expect(feedScoreRows.map(row => row.sourceId).sort()).toEqual([...expectedSourceIds].sort())
        for (const row of feedScoreRows) {
            expect(Number.isFinite(row.score)).toBe(true)
            expect(row.score).toBe(sourceScores.get(row.sourceId))
        }

        await admin.query(`
            LET $now = time::now();
            UPDATE post:${postIds[0]} SET visits = 10, votes.positive = [${admin.user.id}], time = $now;
            UPDATE post:${postIds[1]} SET visits = 100, votes.positive = [${admin.user.id}], time = $now - 2h;
            UPDATE post:${postIds[2]} SET visits = 500, votes.positive = [${admin.user.id}], time = $now - 6h;
            UPDATE post:${postIds[3]} SET visits = 80, votes.positive = [${admin.user.id}], time = $now - 1h;
            UPDATE post:${postIds[4]} SET visits = 200, votes.positive = [${admin.user.id}], time = $now - 30m;
            UPDATE post:${postIds[5]} SET visits = 1000, votes.positive = [${admin.user.id}], time = $now - 24h;
            UPDATE thread:${threadId} SET visits = 40, votes.positive = [${admin.user.id}], time = $now - 4h;
            UPDATE gallery:${galleryId} SET visits = 50, votes.positive = [${admin.user.id}], time = $now - 3h;
            UPDATE ${recordingId} SET visits = 1, votes.positive = [], time = $now - 48h;
        `)

        const expectedSourceIdSet = new Set(expectedSourceIds)
        const expectedFirstSourceIdBySort = {
            new: `post:${postIds[0]}`,
            hot: `post:${postIds[4]}`,
            top: `post:${postIds[5]}`,
        }
        const sortOrders = {
            new: "time DESC, sourceId ASC",
            hot: "hot DESC, time DESC, sourceId ASC",
            top: "score DESC, time DESC, sourceId ASC",
        }
        const expectedOrders = new Map<"new" | "hot" | "top", string[]>()
        for (const sortBy of ["new", "hot", "top"] as const) {
            const expectedOrderResults = await admin.query<Array<Array<{ sourceId: string; time: string; score: number; hot: number }>>>(
                `SELECT sourceId, time, score,
                    <float>score / math::pow(math::max([1, (time::unix(time::now()) - time::unix(time)) / 3600]), 2) AS hot
                FROM discover WHERE sourceId IN [${expectedSourceIds.join(", ")}] ORDER BY ${sortOrders[sortBy]};`,
            )
            const expectedRows = expectedOrderResults[0] ?? []
            const expectedOrder = expectedRows.map(row => row.sourceId)
            expectedOrders.set(sortBy, expectedOrder)
            expect(expectedOrder[0], `${sortBy}: ${JSON.stringify(expectedRows)}`).toBe(expectedFirstSourceIdBySort[sortBy])

            const actualOrder: string[] = []
            for (let offset = 0; ; offset += 2) {
                const response = await fetch(`/api/feed/popular?sortBy=${sortBy}&pageSize=2&offset=${offset}`)
                expectStatus(response, 200, await response.clone().text())
                const page = await response.json() as Page<Sortable>
                expect(page.offset).toBe(offset)
                expect(page.items.length).toBeLessThanOrEqual(2)
                actualOrder.push(...page.items.map(item => item.id).filter(id => expectedSourceIdSet.has(id)))
                if (!page.more) break
            }

            expect(actualOrder).toEqual(expectedOrder)
            expect(actualOrder[0]).toBe(expectedFirstSourceIdBySort[sortBy])
        }

        for (const sortBy of ["new", "hot", "top"] as const) {
            const followingOrder: string[] = []
            for (let offset = 0; offset < expectedSourceIds.length; offset += 2) {
                const page = await admin.fetch<Page<Post | Thread | Gallery | Recording>>(`/api/feed/following?sortBy=${sortBy}&pageSize=2&offset=${offset}`)
                expect(page.offset).toBe(offset)
                expect(page.items.length).toBeLessThanOrEqual(2)
                expect(page.items.every(item => expectedSourceIdSet.has(item.id))).toBe(true)
                expect(page.items.every(item => item.topics.includes(`topic:${topicId}`))).toBe(true)
                followingOrder.push(...page.items.map(item => item.id))
                expect(page.more).toBe(offset + 2 < expectedSourceIds.length)
            }
            expect(followingOrder).toEqual(expectedOrders.get(sortBy))
            expect(followingOrder[0]).toBe(expectedFirstSourceIdBySort[sortBy])
        }

        for (const sortBy of ["new", "hot", "top"] as const) {
            const topicOrder: string[] = []
            let offset = 0
            while (true) {
                const response = await fetch(`/api/topic/${topicId}/feed?sortBy=${sortBy}&pageSize=2&offset=${offset}`)
                expectStatus(response, 200, await response.clone().text())
                const page = await response.json() as Page<Sortable>
                expect(page.pageSize).toBe(2)
                expect(page.offset).toBe(offset)
                expect(page.items.length).toBeLessThanOrEqual(2)
                expect(page.items.every(item => expectedSourceIdSet.has(item.id))).toBe(true)
                topicOrder.push(...page.items.map(item => item.id))
                expect(page.more).toBe(offset + 2 < expectedSourceIds.length)
                if (!page.more) break
                offset += 2
            }

            expect(topicOrder).toEqual(expectedOrders.get(sortBy))
            expect(new Set(topicOrder).size).toBe(expectedSourceIds.length)
        }

        const userOrder: string[] = []
        const seenUserIds = new Set<string>()
        const userId = extractId(admin.user.id)
        if (!userId) throw new Error("Admin user has no ID.")
        let userOffset = 0
        while (true) {
            const response = await fetch(`/api/user/${userId}/feed?sortBy=new&pageSize=2&offset=${userOffset}`)
            expectStatus(response, 200, await response.clone().text())
            const page = await response.json() as Page<Sortable>
            expect(page.pageSize).toBe(2)
            expect(page.offset).toBe(userOffset)
            expect(page.items.length).toBeLessThanOrEqual(2)
            for (const item of page.items) {
                expect(seenUserIds.has(item.id)).toBe(false)
                seenUserIds.add(item.id)
                userOrder.push(item.id)
            }
            if (!page.more) break
            userOffset += 2
        }
        for (const id of expectedSourceIds) {
            expect(userOrder.filter(itemId => itemId === id)).toHaveLength(1)
        }

        const oversizedResponse = await fetch("/api/feed/popular?sortBy=new&pageSize=9999")
        expectStatus(oversizedResponse, 200)
        const oversizedPage = await oversizedResponse.json() as Page<PostPreview>
        expect(oversizedPage.pageSize).toBe(50)
        expect(oversizedPage.items.length).toBeLessThanOrEqual(oversizedPage.pageSize)

        const zeroSizeResponse = await fetch("/api/feed/popular?sortBy=new&pageSize=0")
        expectStatus(zeroSizeResponse, 200)
        const zeroSizePage = await zeroSizeResponse.json() as Page<PostPreview>
        expect(zeroSizePage.pageSize).toBe(1)

        const invalidSizeResponse = await fetch("/api/feed/popular?sortBy=new&pageSize=invalid")
        expectStatus(invalidSizeResponse, 200)
        const invalidSizePage = await invalidSizeResponse.json() as Page<PostPreview>
        expect(invalidSizePage.pageSize).toBe(20)

        const negativeOffsetResponse = await fetch("/api/feed/popular?sortBy=new&pageSize=2&offset=-2")
        expectStatus(negativeOffsetResponse, 200)
        const negativeOffsetPage = await negativeOffsetResponse.json() as Page<PostPreview>
        expect(negativeOffsetPage.offset).toBe(0)

        const invalidOffsetResponse = await fetch("/api/feed/popular?sortBy=new&pageSize=2&offset=invalid")
        expectStatus(invalidOffsetResponse, 200)
        const invalidOffsetPage = await invalidOffsetResponse.json() as Page<PostPreview>
        expect(invalidOffsetPage.offset).toBe(0)

        const maximumOffsetResponse = await fetch("/api/feed/popular?sortBy=new&pageSize=2&offset=999999999")
        expectStatus(maximumOffsetResponse, 200)
        const maximumOffsetPage = await maximumOffsetResponse.json() as Page<PostPreview>
        expect(maximumOffsetPage.offset).toBe(5_000_000)

        const defaultPageResponse = await fetch("/api/feed/popular")
        expectStatus(defaultPageResponse, 200)
        const defaultPage = await defaultPageResponse.json() as Page<Sortable>
        expect(defaultPage.pageSize).toBe(20)
        expect(defaultPage.offset).toBe(0)
        expect(defaultPage.items.length).toBeLessThanOrEqual(defaultPage.pageSize)

        const explicitHotResponse = await fetch("/api/feed/popular?sortBy=hot")
        expectStatus(explicitHotResponse, 200)
        const explicitHotPage = await explicitHotResponse.json() as Page<Sortable>
        expect(defaultPage.items.map(item => item.id)).toEqual(explicitHotPage.items.map(item => item.id))

        const pagedIds: string[] = []
        let finalPage: Page<Sortable> | undefined
        for (let offset = 0; ; offset += 2) {
            const response = await fetch(`/api/feed/popular?sortBy=new&pageSize=2&offset=${offset}`)
            expectStatus(response, 200)
            const page = await response.json() as Page<Sortable>
            expect(page.items.length).toBeLessThanOrEqual(2)
            pagedIds.push(...page.items.map(item => item.id))
            if (!page.more) {
                finalPage = page
                break
            }
        }

        expect(finalPage).toBeDefined()
        expect(finalPage!.items.length).toBeGreaterThan(0)
        expect(finalPage!.more).toBe(false)
        expect(new Set(pagedIds).size).toBe(pagedIds.length)
        const fixtureIds = [...postIds.map(id => `post:${id}`), `thread:${threadId}`, `gallery:${galleryId}`, recordingId]
        expect(new Set(fixtureIds.map(id => id.split(":")[0]))).toEqual(new Set(["post", "thread", "gallery", "recording"]))
        for (const id of fixtureIds) {
            expect(pagedIds.filter(pageId => pageId === id)).toHaveLength(1)
        }
    }
    finally {
        if (topicFollowed) {
            const response = await admin.fetchRaw(`/api/topic/${topicId}/unfollow`)
            expectStatus(response, 200)
        }
        if (threadId) {
            const response = await admin.fetchRaw(`/api/thread/${threadId}/delete`)
            expectStatus(response, 200)
        }
        if (imageId) {
            await admin.query(`DELETE gallery WHERE images CONTAINS media:${imageId}; DELETE media:${imageId};`)
        }
        await admin.query(`DELETE ${recordingId}; DELETE ${audioMediaId};`)
        for (const id of postIds) {
            const response = await admin.fetchRaw(`/api/post/${id}/delete`)
            expectStatus(response, 200)
        }
        await admin.query(`DELETE topic:${topicId};`)
    }
}, 30_000)

itWithSettings("adjusts content Hot ranking without changing eligibility, New, or Top", async ({ appSettings }) => {
    const suffix = uniqueTestId(12)
    const topicId = `hotWindow${suffix}`
    const newer = `post:hotWindowNew${suffix}`
    const older = `post:hotWindowOld${suffix}`
    const records = `[${newer}, ${older}]`
    const updateWindow = (window?: number) => appSettings.update({
        ...appSettings.original,
        feeds: { ...appSettings.original.feeds, hot: { ...appSettings.original.feeds.hot, window } },
    })
    const readOrder = async (sortBy?: "new" | "top") => {
        const path = `/api/topic/${topicId}/feed`
        const page = await admin.fetch<Page<Sortable>>(sortBy ? `${path}?sortBy=${sortBy}` : path)
        return page.items.map(item => item.id)
    }

    try {
        await admin.query(`
            LET $now = time::now();
            CREATE ONLY topic:${topicId};
            CREATE ONLY ${newer} SET user = ${admin.user.id}, title = "Newer Hot post", content = "",
                topics = [topic:${topicId}], visits = 5, votes.positive = [${admin.user.id}], time = $now - 1h;
            CREATE ONLY ${older} SET user = ${admin.user.id}, title = "Older Hot post", content = "",
                topics = [topic:${topicId}], visits = 20, votes.positive = [${admin.user.id}], time = $now - 10h;
        `)

        expect(await readOrder()).toEqual([newer, older])
        expectStatus(await updateWindow(2), 200)
        expect(await readOrder()).toEqual([newer, older])
        expectStatus(await updateWindow(24), 200)
        expect(await readOrder()).toEqual([older, newer])
        expect(await readOrder("new")).toEqual([newer, older])
        expect(await readOrder("top")).toEqual([older, newer])

        const [discoverOrder] = await admin.query<{ sourceId: string; hot: number }[][]>(`
            SELECT sourceId, hot FROM discover WHERE sourceId IN ${records} ORDER BY hot DESC;
        `)
        expect(discoverOrder?.map(item => item.sourceId)).toEqual([older, newer])

        expectStatus(await updateWindow(), 200)
        expect(await readOrder()).toEqual([newer, older])

        expectStatus(await updateWindow(2), 200)
        await admin.query(`UPDATE ${records} SET time = time - 20h;`)
        expect(await readOrder()).toEqual([older, newer])
    }
    finally {
        await admin.query(`DELETE ${records}; DELETE topic:${topicId};`)
    }
}, 30_000)

describe("topics feed ranking", () => {
    it("sorts and paginates the Topics feed by latest activity", async () => {
        const suffix = uniqueTestId(12)
        const topics = {
            multiType: `topicFeedMultiType${suffix}`,
            recent: `topicFeedRecent${suffix}`,
            oldFirst: `topicFeedOldFirst${suffix}`,
            newerFirst: `topicFeedZNewerFirst${suffix}`,
            oldActivity: `topicFeedOldActivity${suffix}`,
            unused: `topicFeedUnused${suffix}`,
        }
        const content = {
            multiPost: `topicFeedMultiPost${suffix}`,
            multiThread: `topicFeedMultiThread${suffix}`,
            multiGallery: `topicFeedMultiGallery${suffix}`,
            multiLink: `topicFeedMultiLink${suffix}`,
            recentPost: `topicFeedRecentPost${suffix}`,
            oldFirstPost: `topicFeedOldFirstPost${suffix}`,
            oldFirstLink: `topicFeedOldFirstLink${suffix}`,
            newerFirstPost: `topicFeedNewerFirstPost${suffix}`,
            newerFirstLink: `topicFeedNewerFirstLink${suffix}`,
            oldActivityPost: `topicFeedOldActivityPost${suffix}`,
        }
        const topicIds = Object.values(topics).map(id => `topic:${id}`)

        async function readAll(sortBy: "new" | "hot" | "top") {
            const ids: string[] = []
            let offset = 0

            while (true) {
                const response = await fetch(`/api/feed/topics?sortBy=${sortBy}&pageSize=3&offset=${offset}`)
                expectStatus(response, 200)
                const page = await response.json() as Page<Topic>
                expect(page.pageSize).toBe(3)
                expect(page.offset).toBe(offset)
                expect(page.items.length).toBeLessThanOrEqual(3)
                ids.push(...page.items.map(topic => topic.id))
                expect(new Set(ids).size).toBe(ids.length)
                if (!page.more) return ids
                offset += page.pageSize
            }
        }

        try {
            await admin.query(`
                LET $now = time::now();
                CREATE ONLY topic:${topics.multiType} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.recent} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.oldFirst} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.newerFirst} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.oldActivity} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.unused} SET visits = 100000, votes.positive = [${admin.user.id}];
                CREATE ONLY post:${content.multiPost} SET
                    user = ${admin.user.id}, title = "Topic activity post", content = "",
                    topics = [topic:${topics.multiType}], time = $now - 4d;
                CREATE ONLY thread:${content.multiThread} SET
                    user = ${admin.user.id}, content = "Topic activity thread",
                    topics = [topic:${topics.multiType}], time = $now - 3d;
                CREATE ONLY gallery:${content.multiGallery} SET
                    user = ${admin.user.id}, title = "Topic activity gallery",
                    topics = [topic:${topics.multiType}], time = $now - 2d;
                CREATE ONLY link:${content.multiLink} SET
                    user = ${admin.user.id}, title = "Topic activity link", url = "https://example.invalid",
                    topics = [topic:${topics.multiType}], time = $now - 1h;
                CREATE ONLY post:${content.recentPost} SET
                    user = ${admin.user.id}, title = "Topic recent activity", content = "",
                    topics = [topic:${topics.recent}], time = $now - 2h;
                CREATE ONLY post:${content.oldFirstPost} SET
                    user = ${admin.user.id}, title = "Topic old first activity", content = "",
                    topics = [topic:${topics.oldFirst}], time = $now - 20d;
                CREATE ONLY link:${content.oldFirstLink} SET
                    user = ${admin.user.id}, title = "Topic newer old activity", url = "https://example.invalid",
                    topics = [topic:${topics.oldFirst}], time = $now - 3h;
                CREATE ONLY post:${content.newerFirstPost} SET
                    user = ${admin.user.id}, title = "Topic newer first use", content = "",
                    topics = [topic:${topics.newerFirst}], time = $now - 5d;
                CREATE ONLY link:${content.newerFirstLink} SET
                    user = ${admin.user.id}, title = "Topic newer latest activity", url = "https://example.invalid",
                    topics = [topic:${topics.newerFirst}], time = $now - 3h;
                CREATE ONLY post:${content.oldActivityPost} SET
                    user = ${admin.user.id}, title = "Topic old activity", content = "",
                    topics = [topic:${topics.oldActivity}], time = $now - 25h;
            `)

            const defaultResponse = await fetch("/api/feed/topics?pageSize=3")
            expectStatus(defaultResponse, 200)
            const defaultPage = await defaultResponse.json() as Page<Topic>
            const hotResponse = await fetch("/api/feed/topics?sortBy=hot&pageSize=3")
            expectStatus(hotResponse, 200)
            const hotPage = await hotResponse.json() as Page<Topic>
            expect(defaultPage.items.map(topic => topic.id)).toEqual(hotPage.items.map(topic => topic.id))

            const newOrder = await readAll("new")
            const hotOrder = await readAll("hot")
            const topOrder = await readAll("top")
            const fixtureOrder = (order: string[]) => order.filter(id => topicIds.includes(id))
            const expectedActivityOrder = [
                `topic:${topics.multiType}`,
                `topic:${topics.recent}`,
                `topic:${topics.newerFirst}`,
                `topic:${topics.oldFirst}`,
                `topic:${topics.oldActivity}`,
                `topic:${topics.unused}`,
            ]

            expect(fixtureOrder(newOrder)).toEqual(expectedActivityOrder)
            expect(fixtureOrder(hotOrder)).toEqual(expectedActivityOrder)
            expect(fixtureOrder(topOrder)[0]).toBe(`topic:${topics.unused}`)
            expect(fixtureOrder(topOrder).indexOf(`topic:${topics.multiType}`))
                .toBeLessThan(fixtureOrder(topOrder).indexOf(`topic:${topics.recent}`))
        }
        finally {
            await admin.query(`
                DELETE gallery:${content.multiGallery};
                DELETE link:${content.multiLink};
                DELETE link:${content.oldFirstLink};
                DELETE link:${content.newerFirstLink};
                DELETE thread:${content.multiThread};
                DELETE post:${content.multiPost};
                DELETE post:${content.recentPost};
                DELETE post:${content.oldFirstPost};
                DELETE post:${content.newerFirstPost};
                DELETE post:${content.oldActivityPost};
                DELETE topic:${topics.multiType};
                DELETE topic:${topics.recent};
                DELETE topic:${topics.oldFirst};
                DELETE topic:${topics.newerFirst};
                DELETE topic:${topics.oldActivity};
                DELETE topic:${topics.unused};
            `)
        }
    }, 30_000)

    it("ranks Hot by active content volume inside the configured recency window", async () => {
        const suffix = uniqueTestId(12)
        const topics = {
            inactive: `topicFeedAInactive${suffix}`,
            single: `topicFeedSingle${suffix}`,
            volume: `topicFeedZVolume${suffix}`,
        }
        const content = {
            inactiveArchived: `topicFeedInactiveArchived${suffix}`,
            replyParent: `topicFeedReplyParent${suffix}`,
            inactiveReply: `topicFeedInactiveReply${suffix}`,
            single: `topicFeedSingleItem${suffix}`,
            volumeFirst: `topicFeedVolumeFirst${suffix}`,
            volumeSecond: `topicFeedVolumeSecond${suffix}`,
        }
        const topicIds = Object.values(topics).map(id => `topic:${id}`)
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const updateHotSettings = (recency: number, window?: number) => admin.fetchRaw(
            `/api/admin/settings/${extractId(originalSettings.id)}/update`,
            {
                method: "POST",
                body: {
                    ...originalSettings,
                    feeds: {
                        ...originalSettings.feeds,
                        hot: { recency, window },
                    },
                },
            },
        )

        async function readAll(sortBy: "hot" | "top") {
            const ids: string[] = []
            let offset = 0

            while (true) {
                const response = await fetch(`/api/feed/topics?sortBy=${sortBy}&pageSize=50&offset=${offset}`)
                expectStatus(response, 200)
                const page = await response.json() as Page<Topic>
                ids.push(...page.items.map(topic => topic.id))
                if (!page.more) return ids
                offset += page.pageSize
            }
        }

        try {
            expectStatus(await updateHotSettings(24), 200)
            await admin.query(`
                LET $now = time::now();
                CREATE ONLY topic:${topics.inactive} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.single} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY topic:${topics.volume} SET visits = 1, votes.positive = [${admin.user.id}];
                CREATE ONLY post:${content.inactiveArchived} SET
                    user = ${admin.user.id}, title = "Archived topic activity", content = "",
                    topics = [topic:${topics.inactive}], time = $now - 30m, status = "archived";
                CREATE ONLY thread:${content.replyParent} SET
                    user = ${admin.user.id}, content = "Topic activity reply parent",
                    topics = [], time = $now - 40m;
                CREATE ONLY thread:${content.inactiveReply} SET
                    user = ${admin.user.id}, content = "Inactive topic reply",
                    topics = [topic:${topics.inactive}], replyTo = thread:${content.replyParent}, time = $now - 30m;
                CREATE ONLY post:${content.single} SET
                    user = ${admin.user.id}, title = "Single topic activity", content = "",
                    topics = [topic:${topics.single}], time = $now - 7h;
                CREATE ONLY post:${content.volumeFirst} SET
                    user = ${admin.user.id}, title = "First volume activity", content = "",
                    topics = [topic:${topics.volume}], time = $now - 8h;
                CREATE ONLY post:${content.volumeSecond} SET
                    user = ${admin.user.id}, title = "Second volume activity", content = "",
                    topics = [topic:${topics.volume}], time = $now - 8h;
            `)

            const fixtureOrder = (order: string[]) => order.filter(id => topicIds.includes(id))
            const hotOrder = fixtureOrder(await readAll("hot"))
            const topOrder = fixtureOrder(await readAll("top"))
            expect(hotOrder.indexOf(`topic:${topics.volume}`))
                .toBeLessThan(hotOrder.indexOf(`topic:${topics.single}`))
            expect(topOrder.indexOf(`topic:${topics.volume}`))
                .toBeLessThan(topOrder.indexOf(`topic:${topics.inactive}`))
            expect(hotOrder[hotOrder.length - 1]).toBe(`topic:${topics.inactive}`)

            expectStatus(await updateHotSettings(24, 1), 200)
            expect(fixtureOrder(await readAll("hot"))).toEqual(hotOrder)

            expectStatus(await updateHotSettings(6, 1), 200)
            const shorterWindowOrder = fixtureOrder(await readAll("hot"))
            expect(shorterWindowOrder.indexOf(`topic:${topics.single}`))
                .toBeLessThan(shorterWindowOrder.indexOf(`topic:${topics.volume}`))
        }
        finally {
            try {
                await admin.query(`
                    DELETE thread:${content.inactiveReply};
                    DELETE thread:${content.replyParent};
                    DELETE post:${content.inactiveArchived};
                    DELETE post:${content.single};
                    DELETE post:${content.volumeFirst};
                    DELETE post:${content.volumeSecond};
                    DELETE topic:${topics.inactive};
                    DELETE topic:${topics.single};
                    DELETE topic:${topics.volume};
                `)
            }
            finally {
                expectStatus(await admin.fetchRaw(
                    `/api/admin/settings/${extractId(originalSettings.id)}/update`,
                    { method: "POST", body: originalSettings },
                ), 200, "restore app settings")
            }
        }
    }, 30_000)
})

describe("feed availability", () => {
    let originalSettings: AppSettings
    let settingsId: string

    beforeAll(async () => {
        originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const id = extractId(originalSettings.id)
        if (!id) throw new Error("App settings record has no ID.")
        settingsId = id
    })

    it("enforces dedicated feed availability without blocking shared or aggregate reads", async () => {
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
                    title: `Disabled feed aggregate ${uniqueTestId()}`,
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
    }, 30_000)

    it("enforces saved feed availability across pages and APIs", async () => {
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
            name: `Saved feed availability ${uniqueTestId()}`,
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
    }, 30_000)
})

