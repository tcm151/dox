import { randomUUID } from "node:crypto"
import { describe, expect, it } from "vitest"
import type { Feed, Page, Sortable } from "../../shared/types"
import type { SavedFeedInput } from "../../shared/types/requests"
import { extractId } from "../../shared/utils/records"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const author = exampleServer.users.sampleUser04

describe("saved feeds", () => {
    it("creates, lists, reads, and updates private saved feed definitions", async () => {
        const run = randomUUID().replaceAll("-", "")
        const input: SavedFeedInput = {
            name: `Saved feed ${run}`,
            description: ` Curated feed ${run} `,
            users: [admin.user.id],
            topics: [],
            types: ["post", "thread"],
            mode: "any",
            sort: "hot",
            visibility: "private",
        }
        let feedId: string | undefined

        try {
            expectStatus(await fetch("/api/feed"), 401)
            expectStatus(await fetch("/api/feed/add", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(input),
            }), 401)

            const createResponse = await author.fetchRaw<Feed>("/api/feed/add", {
                method: "POST",
                body: input,
            })
            expectStatus(createResponse, 200)
            const created = createResponse._data!
            feedId = extractId(created.id)
            expect(created.author.id).toBe(author.user.id)
            expect(created.name).toBe(input.name)
            expect(created.description).toBe(input.description.trim())
            expect(created.users).toEqual([{ id: admin.user.id, name: admin.user.name }])
            expect(created.topics).toEqual(input.topics)
            expect(created.types).toEqual(input.types)
            expect(created.mode).toBe(input.mode)
            expect(created.sort).toBe(input.sort)

            const listResponse = await author.fetchRaw<Feed[]>("/api/feed")
            expectStatus(listResponse, 200)
            const listedFeed = listResponse._data!.find(feed => feed.id === created.id)
            expect(listedFeed).toMatchObject({
                id: created.id,
                users: [{ id: admin.user.id, name: admin.user.name }],
            })

            const otherUserList = await admin.fetchRaw<Feed[]>("/api/feed")
            expectStatus(otherUserList, 200)
            expect(otherUserList._data!.some(feed => feed.id === created.id)).toBe(false)

            const readResponse = await author.fetchRaw<Feed>(`/api/feed/${feedId}`)
            expectStatus(readResponse, 200)
            expect(readResponse._data!.id).toBe(created.id)

            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}`), 404)

            const updatedInput: SavedFeedInput = {
                ...input,
                name: `Updated feed ${run}`,
                description: `Updated description ${run}`,
                types: ["gallery"],
                mode: "all",
                sort: "top",
            }
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: updatedInput,
            }), 404)

            const updateResponse = await author.fetchRaw<Feed>(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: updatedInput,
            })
            expectStatus(updateResponse, 200)
            expect(updateResponse._data!.name).toBe(updatedInput.name)
            expect(updateResponse._data!.description).toBe(updatedInput.description)
            expect(updateResponse._data!.types).toEqual(updatedInput.types)
            expect(updateResponse._data!.mode).toBe(updatedInput.mode)
            expect(updateResponse._data!.sort).toBe(updatedInput.sort)
            expect(updateResponse._data!.updated).toBeTruthy()

            const duplicateResponse = await author.fetchRaw("/api/feed/add", {
                method: "POST",
                body: updatedInput,
            })
            expectStatus(duplicateResponse, 409)

            const invalidResponse = await author.fetchRaw("/api/feed/add", {
                method: "POST",
                body: { ...input, name: "   ", types: ["video"], extra: true },
            })
            expectStatus(invalidResponse, 400)
            expect(invalidResponse._data).toMatchObject({
                message: "extra: is not an allowed field. name: must be at least 1 character after trimming. types[0]: must be one of: post, link, thread, gallery",
            })

            const emptyInput: SavedFeedInput = {
                ...input,
                users: [],
                topics: [],
                types: [],
            }
            const emptyCreate = await author.fetchRaw("/api/feed/add", {
                method: "POST",
                body: emptyInput,
            })
            expectStatus(emptyCreate, 400)
            expect(emptyCreate._data).toMatchObject({ message: "must include at least one user, topic, or content type" })

            const emptyUpdate = await author.fetchRaw(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: emptyInput,
            })
            expectStatus(emptyUpdate, 400)
            expect(emptyUpdate._data).toMatchObject({ message: "must include at least one user, topic, or content type" })

            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/delete`, { method: "POST" }), 404)
            const deleteResponse = await author.fetchRaw<boolean>(`/api/feed/${feedId}/delete`, {
                method: "POST",
            })
            expectStatus(deleteResponse, 200)
            expect(deleteResponse._data).toBe(true)
            expectStatus(await author.fetchRaw(`/api/feed/${feedId}`), 404)
        }
        finally {
            if (feedId) {
                await admin.query(`DELETE feed:${feedId};`)
            }
        }
    })

    it("requires a nonblank saved feed description of at most 256 characters", async () => {
        const run = randomUUID().replaceAll("-", "")
        const input: SavedFeedInput = {
            name: `Description boundary ${run}`,
            description: "x".repeat(256),
            users: [admin.user.id],
            topics: [],
            types: ["post"],
            mode: "any",
            sort: "hot",
            visibility: "private",
        }
        let feedId: string | undefined

        try {
            const createResponse = await author.fetchRaw<Feed>("/api/feed/add", {
                method: "POST",
                body: input,
            })
            expectStatus(createResponse, 200)
            feedId = extractId(createResponse._data!.id)
            if (!feedId) throw new Error("Created feed has no record ID.")
            expect(createResponse._data!.description).toBe(input.description)

            const missingDescription = {
                name: input.name,
                users: input.users,
                topics: input.topics,
                types: input.types,
                mode: input.mode,
                sort: input.sort,
                visibility: input.visibility,
            }
            const invalidBodies: unknown[] = [
                { ...input, description: "" },
                { ...input, description: "   " },
                { ...input, description: "x".repeat(257) },
                missingDescription,
            ]

            for (const body of invalidBodies) {
                expectStatus(await author.fetchRaw("/api/feed/add", {
                    method: "POST",
                    body,
                }), 400)
                expectStatus(await author.fetchRaw(`/api/feed/${feedId}/update`, {
                    method: "POST",
                    body,
                }), 400)
            }
        }
        finally {
            if (feedId) {
                await admin.query(`DELETE feed:${feedId};`)
            }
        }
    })

    it("discovers, follows, views, and unfollows public saved feeds", async () => {
        const run = randomUUID().replaceAll("-", "")
        const input: SavedFeedInput = {
            name: `Public feed ${run}`,
            description: `Public feed description ${run}`,
            users: [author.user.id],
            topics: [],
            types: ["post"],
            mode: "any",
            sort: "hot",
            visibility: "private",
        }
        let feedId: string | undefined

        try {
            const createResponse = await author.fetchRaw<Feed>("/api/feed/add", {
                method: "POST",
                body: input,
            })
            expectStatus(createResponse, 200)
            const created = createResponse._data!
            feedId = extractId(created.id)
            if (!feedId) throw new Error("Created feed has no record ID.")
            expect(created.visibility).toBe("private")

            expectStatus(await fetch(`/api/feed/${feedId}`), 404)
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/follow`, { method: "POST" }), 404)
            const privateDirectory = await fetch("/api/feed/discover")
            expectStatus(privateDirectory, 200)
            const privateDirectoryData = await privateDirectory.json() as Page<Feed>
            expect(privateDirectoryData.items.some(feed => feed.id === created.id)).toBe(false)

            const publicInput = { ...input, visibility: "public" as const }
            const publishResponse = await author.fetchRaw<Feed>(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: publicInput,
            })
            expectStatus(publishResponse, 200)
            expect(publishResponse._data!.visibility).toBe("public")

            const publicRead = await fetch(`/api/feed/${feedId}`)
            expectStatus(publicRead, 200)
            const publicReadData = await publicRead.json() as Feed
            expect(publicReadData.author.name).toBe(author.user.name)
            expect(publicReadData.followers).toEqual([])

            const nonFollowerRead = await admin.fetchRaw<Feed>(`/api/feed/${feedId}`)
            expectStatus(nonFollowerRead, 200)
            expect(nonFollowerRead._data!.followers).toEqual([])
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: publicInput,
            }), 404)
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/delete`, { method: "POST" }), 404)

            const publicItems = await fetch(`/api/feed/${feedId}/items`)
            expectStatus(publicItems, 200)

            const directory = await fetch("/api/feed/discover?pageSize=50")
            expectStatus(directory, 200)
            const directoryData = await directory.json() as Page<Feed>
            expect(directoryData.items.some(feed => feed.id === created.id)).toBe(true)

            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/follow`, { method: "POST" }), 200)
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/follow`, { method: "POST" }), 200)
            const followedFeed = (await admin.fetchRaw<Feed[]>(`/api/feed`))._data!
                .find(feed => feed.id === created.id)
            expect(followedFeed?.followers).toContain(admin.user.id)

            const privateUpdate = await author.fetchRaw<Feed>(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: { ...input, visibility: "private" },
            })
            expectStatus(privateUpdate, 200)
            expect(privateUpdate._data!.followers).toContain(admin.user.id)
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}`), 404)
            expect((await admin.fetchRaw<Feed[]>("/api/feed"))._data!.some(feed => feed.id === created.id)).toBe(false)

            await author.fetchRaw(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: publicInput,
            })
            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/unfollow`, { method: "POST" }), 200)
            expect((await admin.fetchRaw<Feed[]>("/api/feed"))._data!.some(feed => feed.id === created.id)).toBe(false)

            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/follow`, { method: "POST" }), 200)
            const deleteResponse = await author.fetchRaw<boolean>(`/api/feed/${feedId}/delete`, { method: "POST" })
            expectStatus(deleteResponse, 200)
            expect(deleteResponse._data).toBe(true)
            feedId = undefined
        }
        finally {
            if (feedId) {
                await admin.query(`DELETE feed:${feedId};`)
            }
        }
    })

    it("applies saved feed match modes and pages results using the saved sort", async () => {
        const run = randomUUID().replaceAll("-", "")
        const topicId = `savedFeed${run}`
        const topic = `topic:${topicId}`
        const matchedPostIds = [
            `savedFeedOld_${run}`,
            `savedFeedMiddle_${run}`,
            `savedFeedNew_${run}`,
        ]
        const userOnlyPostId = `savedFeedUserOnly_${run}`
        const topicOnlyPostId = `savedFeedTopicOnly_${run}`
        const unrelatedPostId = `savedFeedUnrelated_${run}`
        const threadId = `savedFeedThread_${run}`
        let feedId: string | undefined

        try {
            await admin.query(`
                LET $now = time::now();
                CREATE ONLY ${topic} SET visits = 1;
                CREATE ONLY post:${matchedPostIds[0]} SET
                    user = ${author.user.id},
                    title = "Saved feed old ${run}",
                    content = "",
                    topics = [${topic}],
                    time = $now - 3h;
                CREATE ONLY post:${matchedPostIds[1]} SET
                    user = ${author.user.id},
                    title = "Saved feed middle ${run}",
                    content = "",
                    topics = [${topic}],
                    time = $now - 2h;
                CREATE ONLY post:${matchedPostIds[2]} SET
                    user = ${author.user.id},
                    title = "Saved feed new ${run}",
                    content = "",
                    topics = [${topic}],
                    time = $now - 1h;
                CREATE ONLY post:${userOnlyPostId} SET
                    user = ${author.user.id},
                    title = "Saved feed user only ${run}",
                    content = "",
                    topics = [],
                    time = $now - 5h;
                CREATE ONLY post:${topicOnlyPostId} SET
                    user = ${admin.user.id},
                    title = "Saved feed topic only ${run}",
                    content = "",
                    topics = [${topic}],
                    time = $now - 30m;
                CREATE ONLY post:${unrelatedPostId} SET
                    user = ${admin.user.id},
                    title = "Saved feed unrelated ${run}",
                    content = "",
                    topics = [],
                    time = $now;
                CREATE ONLY thread:${threadId} SET
                    user = ${author.user.id},
                    content = "Saved feed thread ${run}",
                    topics = [${topic}],
                    time = $now - 15m;
            `)

            const input: SavedFeedInput = {
                name: `Saved content ${run}`,
                description: `A focused feed for ${run}`,
                users: [author.user.id],
                topics: [topic],
                types: ["post", "link", "thread", "gallery"],
                mode: "any",
                sort: "new",
                visibility: "private",
            }
            const createResponse = await author.fetchRaw<Feed>("/api/feed/add", {
                method: "POST",
                body: input,
            })
            expectStatus(createResponse, 200)
            const feed = createResponse._data!
            feedId = extractId(feed.id)
            if (!feedId) throw new Error("Created feed has no record ID.")

            expectStatus(await admin.fetchRaw(`/api/feed/${feedId}/items`), 404)

            const anyResponse = await author.fetchRaw<Page<Sortable>>(`/api/feed/${feedId}/items?pageSize=50`)
            expectStatus(anyResponse, 200)
            const anyIds = anyResponse._data!.items.map(item => item.id)
            for (const id of [...matchedPostIds, userOnlyPostId, topicOnlyPostId, `thread:${threadId}`]) {
                expect(anyIds).toContain(id.includes(":") ? id : `post:${id}`)
            }
            expect(anyIds).not.toContain(`post:${unrelatedPostId}`)

            const typeRestrictedAnyInput: SavedFeedInput = {
                ...input,
                types: ["post"],
            }
            expectStatus(await author.fetchRaw(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: typeRestrictedAnyInput,
            }), 200)

            const typeRestrictedAnyResponse = await author.fetchRaw<Page<Sortable>>(`/api/feed/${feedId}/items?pageSize=50`)
            expectStatus(typeRestrictedAnyResponse, 200)
            expect(typeRestrictedAnyResponse._data!.items.map(item => item.id)).not.toContain(`thread:${threadId}`)

            const allInput: SavedFeedInput = {
                ...input,
                types: ["post"],
                mode: "all",
            }
            expectStatus(await author.fetchRaw(`/api/feed/${feedId}/update`, {
                method: "POST",
                body: allInput,
            }), 200)

            const firstPageResponse = await author.fetchRaw<Page<Sortable>>(`/api/feed/${feedId}/items?pageSize=2`)
            expectStatus(firstPageResponse, 200)
            expect(firstPageResponse._data!.items.map(item => item.id)).toEqual([
                `post:${matchedPostIds[2]}`,
                `post:${matchedPostIds[1]}`,
            ])
            expect(firstPageResponse._data!.offset).toBe(0)
            expect(firstPageResponse._data!.more).toBe(true)

            const secondPageResponse = await author.fetchRaw<Page<Sortable>>(`/api/feed/${feedId}/items?pageSize=2&offset=2`)
            expectStatus(secondPageResponse, 200)
            expect(secondPageResponse._data!.items.map(item => item.id)).toEqual([`post:${matchedPostIds[0]}`])
            expect(secondPageResponse._data!.offset).toBe(2)
            expect(secondPageResponse._data!.more).toBe(false)
        }
        finally {
            if (feedId) {
                await admin.query(`DELETE feed:${feedId};`)
            }
            await admin.query(`
                DELETE post:${matchedPostIds[0]};
                DELETE post:${matchedPostIds[1]};
                DELETE post:${matchedPostIds[2]};
                DELETE post:${userOnlyPostId};
                DELETE post:${topicOnlyPostId};
                DELETE post:${unrelatedPostId};
                DELETE thread:${threadId};
                DELETE ${topic};
            `)
        }
    })
})
