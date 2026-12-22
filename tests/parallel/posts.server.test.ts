import { describe, expect, it } from "vitest"
import { expectStatus, fetch, grabExampleServer, grabUser, uniqueTestIp } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { extractId } from "../../shared/utils/records"
import type { Comment, Page, Link, Pin, Post, Sortable } from "../../shared/types"
import type { PostPreview, SearchResult } from "../../shared/types/previews"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const otherCommenter = exampleServer.users.commentAuthor
const title = `Integration test post ${uniqueTestId()}`
const content = "Published by the integration test."
const postRequest = {
    title,
    content,
    topics: [],
    images: [],
}

it("rejects post publishing without authentication", async () => {
    const response = await fetch("/api/post/add", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
        body: JSON.stringify(postRequest),
    })

    expectStatus(response, 401)
})

it("includes published links in the author's feed", async () => {
    const linkId = `userFeedLink${uniqueTestId()}`

    try {
        await admin.query(`
            CREATE ONLY link:${linkId} SET
                user = ${admin.user.id},
                title = "Author feed link",
                url = "https://example.invalid/article";
        `)

        const feed = await admin.fetch<Page<Link>>(`/api/user/${extractId(admin.user.id)}/feed?sortBy=new`)
        expect(feed.items.find(item => item.id === `link:${linkId}`)).toMatchObject({
            title: "Author feed link",
            url: "https://example.invalid/article",
            preview: {},
        })
    }
    finally {
        await admin.query(`DELETE link:${linkId};`)
    }
})

it("soft-deletes links with comments using status", async () => {
    const linkId = `linkDelete${uniqueTestId()}`
    const linkRecord = `link:${linkId}`
    let commentId: string | undefined

    try {
        await admin.query(`
            CREATE ONLY ${linkRecord} SET
                user = ${admin.user.id},
                title = "Link to delete",
                url = "https://example.invalid/article";
        `)

        const commentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
            method: "POST",
            body: {
                context: linkRecord,
                replyTo: linkRecord,
                content: `Link delete comment ${uniqueTestId()}`,
            },
        })
        expect(commentResponse.status, "create a comment on the link").toBe(200)
        commentId = extractId(commentResponse._data!)

        const deleteResponse = await admin.fetchRaw(`/api/link/${linkId}/delete`)
        expect(deleteResponse.status, "delete the link").toBe(200)

        const deletedLinkStatus = await admin.query<string[]>(
            `SELECT VALUE status FROM ONLY ${linkRecord};`,
        )
        expect(deletedLinkStatus[0]).toBe("deleted")

        const deletedLink = await admin.fetch<Link>(`/api/link/${linkId}`)
        expect(deletedLink.status).toBe("deleted")
        expect(deletedLink).not.toHaveProperty("deleted")
    }
    finally {
        await admin.query([
            `DELETE notification WHERE context = ${linkRecord};`,
            ...(commentId ? [`DELETE notification WHERE context = comment:${commentId};`] : []),
            ...(commentId ? [`DELETE comment:${commentId};`] : []),
            `DELETE ${linkRecord};`,
        ].join("\n"))
    }
})

it("denies app pin and archive actions to developer-only accounts", async () => {
    const username = `DevActions${uniqueTestId(12)}`
    const password = "DevActionsTest-password"
    const registerResponse = await fetch("/api/user/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            username,
            email: `${username.toLowerCase()}@example.invalid`,
            password,
        }),
    })
    expectStatus(registerResponse, 200, "developer-only account registration stage")
    const accessToken = await registerResponse.text()

    const profileResponse = await fetch("/api/profile/authenticate", {
        headers: { Authorization: accessToken },
    })
    expectStatus(profileResponse, 200, "developer-only account authentication stage")
    const developer = await profileResponse.json() as { id: string }

    try {
        await admin.query(`UPDATE ${developer.id} SET roles = ["developer"];`)

        const protectedActions = [
            ...["post", "thread", "gallery", "link", "recording"].flatMap(type => [
                `/api/${type}/missing/archive`,
                `/api/${type}/missing/restore`,
            ]),
            "/api/post/missing/pin",
            "/api/thread/missing/pin",
            "/api/gallery/missing/pin",
            "/api/link/missing/pin",
            "/api/admin/pin/missing/delete",
        ]
        for (const path of protectedActions) {
            const response = await fetch(path, {
                method: "POST",
                headers: { Authorization: accessToken },
            })
            expectStatus(response, 403, `developer-only authorization for ${path}`)
        }

        const updatePinResponse = await fetch("/api/admin/pin/missing/update", {
            method: "POST",
            headers: { Authorization: accessToken, "Content-Type": "application/json" },
            body: JSON.stringify({ active: true }),
        })
        expectStatus(updatePinResponse, 403, "developer-only app pin update authorization")
    }
    finally {
        await admin.query(`
            DELETE session WHERE id = ${accessToken};
            DELETE userSettings WHERE user = ${developer.id};
            DELETE account WHERE user = ${developer.id};
            DELETE ${developer.id};
        `)
    }
})

it("archives and restores content idempotently and allows application pins", async () => {
    const linkId = `linkActions${uniqueTestId()}`
    const linkRecord = `link:${linkId}`
    const postId = `postActions${uniqueTestId()}`
    const galleryId = `galleryActions${uniqueTestId()}`
    const archiveTargets = [
        { type: "post", id: postId, record: `post:${postId}` },
        { type: "gallery", id: galleryId, record: `gallery:${galleryId}` },
        { type: "link", id: linkId, record: linkRecord },
    ]

    try {
        await admin.query(`
            CREATE ONLY post:${postId} SET
                user = ${admin.user.id},
                title = "Post actions test",
                content = "Archive action test.";
            CREATE ONLY gallery:${galleryId} SET
                user = ${admin.user.id},
                description = "Gallery actions test",
                images = [];
            CREATE ONLY ${linkRecord} SET
                user = ${admin.user.id},
                title = "Link actions test",
                url = "https://example.invalid/actions";
        `)

        for (const target of archiveTargets) {
            const archive = () => admin.fetchRaw(`/api/${target.type}/${target.id}/archive`, { method: "POST" })
            const restore = () => admin.fetchRaw(`/api/${target.type}/${target.id}/restore`, { method: "POST" })
            const getStatus = async () => (await admin.query<string[]>(`SELECT VALUE status FROM ONLY ${target.record};`))[0]
            expectStatus(await archive(), 200)
            expect(await getStatus()).toBe("archived")
            expectStatus(await archive(), 200)
            expect(await getStatus()).toBe("archived")
            expectStatus(await restore(), 200)
            expect(await getStatus()).toBe("active")
            expectStatus(await restore(), 200)
            expect(await getStatus()).toBe("active")
        }

        await admin.query(`UPDATE ${linkRecord} SET status = "quarantined";`)
        expectStatus(await admin.fetchRaw(`/api/link/${linkId}/archive`, { method: "POST" }), 409)
        expectStatus(await admin.fetchRaw(`/api/link/${linkId}/restore`, { method: "POST" }), 409)
        expect((await admin.query<string[]>(`SELECT VALUE status FROM ONLY ${linkRecord};`))[0]).toBe("quarantined")
        await admin.query(`UPDATE ${linkRecord} SET status = "active";`)

        const pinResponse = await admin.fetchRaw<boolean>(`/api/link/${linkId}/pin`, { method: "POST" })
        expectStatus(pinResponse, 200)
        expect(pinResponse._data).toBe(true)
        const pins = await admin.query<Array<Pin[]>>(`SELECT * FROM pin WHERE item = ${linkRecord} AND scope = "app";`)
        expect(pins[0]).toHaveLength(1)
        const pinId = extractId(pins[0]![0]!.id)
        for (const target of archiveTargets.filter(target => target.type !== "link")) {
            const response = await admin.fetchRaw<boolean>(`/api/${target.type}/${target.id}/pin`, { method: "POST" })
            expectStatus(response, 200, `app pin ${target.type}`)
            expect(response._data).toBe(true)

            const targetPins = await admin.query<Array<Pin[]>>(`SELECT * FROM pin WHERE item = ${target.record} AND scope = "app";`)
            expect(targetPins[0]).toHaveLength(1)
        }
        const managedPins = await admin.fetch<Pin[]>("/api/admin/pin")
        expect(managedPins.find(pin => pin.item.id === linkRecord)?.active).toBe(false)
        const visiblePins = await admin.fetch<Pin[]>("/api/feed/pinned")
        expect(visiblePins.find(pin => pin.item.id === linkRecord)).toBeUndefined()

        expectStatus(await admin.fetchRaw(`/api/admin/pin/${pinId}/update`, {
            method: "POST",
            body: { active: true },
        }), 200)
        const activatedPins = await admin.fetch<Pin[]>("/api/feed/pinned")
        expect(activatedPins.find(pin => pin.item.id === linkRecord)).toBeDefined()
    }
    finally {
        await admin.query(`
            DELETE pin WHERE item = ${linkRecord};
            DELETE pin WHERE item = gallery:${galleryId};
            DELETE pin WHERE item = post:${postId};
            DELETE ${linkRecord};
            DELETE gallery:${galleryId};
            DELETE post:${postId};
        `)
    }
})

it("publishes and deletes an authenticated post", async () => {
    const response = await admin.fetchRaw<Post["id"]>("/api/post/add", {
        method: "POST",
        body: postRequest,
    })
    expectStatus(response, 200)

    const postIdValue = response._data!
    expect(typeof postIdValue).toBe("string")
    const post = await admin.fetch<Post>(`/api/post/${extractId(postIdValue)}`)
    expect(post.id).toMatch(/^post:/)
    expect(post.title).toBe(title)
    expect(post.content).toBe(content)
    expect(post.user.id).toBe(admin.user.id)

    const postId = extractId(post.id)
    expect(postId).toBeDefined()

    const deleteResponse = await admin.fetchRaw(`/api/post/${postId}/delete`)
    expectStatus(deleteResponse, 200)
})

it("enforces title length for published posts and reply posts", async () => {
    const body = { ...postRequest, content: `Post title boundary ${uniqueTestId()}` }
    const maxTitle = `${"L".repeat(126)}\u{1F642}`
    const publish = (title: string, replyTo?: string) => admin.fetchRaw<Post["id"]>("/api/post/add", {
        method: "POST",
        body: { ...body, title, replyTo },
    })

    try {
        const short = await publish(" abc ")
        expectStatus(short, 400, "reject a title one character below the trimmed minimum")
        expect(JSON.stringify(short._data)).toContain("title: must be at least 4 characters after trimming")

        const parent = await publish(" Four ")
        expectStatus(parent, 200, "accept a title at the trimmed minimum")
        const parentId = parent._data
        if (!parentId) throw new Error("The boundary post was not created.")

        const long = await publish(`${maxTitle}L`, parentId)
        expectStatus(long, 400, "reject a reply title one UTF-16 code unit over the maximum")
        expect(JSON.stringify(long._data)).toContain("title: must be no more than 128 characters")

        expectStatus(await publish(maxTitle, parentId), 200, "accept a reply title at the maximum")
        const [published] = await admin.query<Pick<Post, "title" | "replyTo">[][]>(`
            SELECT title, replyTo FROM post WHERE content = ${JSON.stringify(body.content)};
        `)
        expect(published).toHaveLength(2)
        expect(published).toContainEqual(expect.objectContaining({ title: " Four " }))
        expect(published).toContainEqual({ title: maxTitle, replyTo: parentId })
    }
    finally {
        await admin.query(`DELETE post WHERE content = ${JSON.stringify(body.content)};`)
    }
})

describe("post metadata and moderation", () => {
    it("persists supported tags on posts and comments", async () => {
        const postResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: { ...postRequest, title: `Content visibility ${uniqueTestId()}`, tags: ["spoiler"] },
        })
        expectStatus(postResponse, 200)

        const postIdValue = postResponse._data!
        const postId = extractId(postIdValue)
        const post = await admin.fetch<Post>(`/api/post/${postId}`)
        expect(post.tags).toEqual(["spoiler"])

        let commentId: string | undefined
        try {
            await expect(admin.query(`UPDATE post:${postId} SET tags = ["unsupported"];`)).rejects.toThrow()
            expect((await admin.fetch<Post>(`/api/post/${postId}`)).tags).toEqual(["spoiler"])

            const commentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: {
                    context: postIdValue,
                    replyTo: postIdValue,
                    content: `Tagged comment ${uniqueTestId()}`,
                    tags: ["nsfw"],
                },
            })
            expectStatus(commentResponse, 200, "comment creation stage")
            const commentIdValue = commentResponse._data!
            commentId = extractId(commentIdValue)
            const postWithComment = await admin.fetch<Post>(`/api/post/${postId}`)
            expect(postWithComment.comments).toContainEqual(expect.objectContaining({ id: commentIdValue, tags: ["nsfw"] }))
            await expect(admin.query(`UPDATE comment:${commentId} SET tags = ["unsupported"];`)).rejects.toThrow()
            expect((await admin.fetch<Post>(`/api/post/${postId}`)).comments).toContainEqual(
                expect.objectContaining({ id: commentIdValue, tags: ["nsfw"] }),
            )

            const invalidTagResponse = await admin.fetchRaw("/api/comment/add", {
                method: "POST",
                body: {
                    context: postIdValue,
                    replyTo: postIdValue,
                    content: `Invalid-tag comment ${uniqueTestId()}`,
                    tags: ["unsupported"],
                },
            })
            expectStatus(invalidTagResponse, 400, "invalid comment tag")
        }
        finally {
            await admin.query([
                ...(commentId ? [`DELETE notification WHERE context = comment:${commentId};`] : []),
                ...(commentId ? [`DELETE comment:${commentId};`] : []),
                `DELETE notification WHERE context = post:${postId};`,
                `DELETE post:${postId};`,
            ].join("\n"))
        }
    })

    it("allows admins to add post tags without allowing members or authors to remove them", async () => {
        const regularUser = exampleServer.users.commentAuthor
        const title = `Post tag permissions ${uniqueTestId()}`
        let postId: string | undefined

        try {
            const createResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: { ...postRequest, title, tags: ["spoiler"] },
            })
            expectStatus(createResponse, 200, "post creation stage")
            postId = extractId(createResponse._data!)

            const deniedResponse = await regularUser.fetchRaw(`/api/post/${postId}/tag/add`, {
                method: "POST",
                body: { tag: "nsfw" },
            })
            expectStatus(deniedResponse, 403, "member authorization stage")

            const addResponse = await admin.fetchRaw(`/api/post/${postId}/tag/add`, {
                method: "POST",
                body: { tag: "nsfw" },
            })
            expectStatus(addResponse, 204, "admin tag addition stage")

            const editResponse = await admin.fetchRaw(`/api/post/${postId}/edit`, {
                method: "POST",
                body: { content: "Edited without changing tags." },
            })
            expectStatus(editResponse, 200, "author edit stage")
            expect((await admin.fetch<Post>(`/api/post/${postId}`)).tags).toEqual(["spoiler", "nsfw"])
        }
        finally {
            if (postId) {
                await admin.query(`DELETE notification WHERE context = post:${postId}; DELETE post:${postId};`)
            }
        }
    })

    it("projects moderation state onto post lists, feed, search, and pinned items", async () => {
        const searchTerm = `projectionmarker${uniqueTestId()}`
        const previewContent = `${searchTerm} ${"preview text ".repeat(90)}`
        const expectedContent = previewContent.slice(0, 1024)
        const topicId = `projectionTopic${uniqueTestId()}`
        const threadId = `moderatedPinThread${uniqueTestId()}`
        const galleryId = `moderatedPinGallery${uniqueTestId()}`
        const unmoderatedGalleryId = `unmoderatedPinGallery${uniqueTestId()}`
        const response = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: { ...postRequest, title: `Moderation ${searchTerm}`, content: previewContent, topics: [`topic:${topicId}`] },
        })
        expectStatus(response, 200, "post creation stage")
        const post = { id: response._data! }
        const postId = extractId(post.id)
        expect(postId).toBeDefined()

        try {
            await admin.query(`
                CREATE moderation SET subject = post:${postId}, locked = "item";
                CREATE pin SET item = post:${postId}, user = ${admin.user.id}, active = true;
                CREATE pin SET item = post:${postId}, user = ${admin.user.id}, scope = "topic", topic = topic:${topicId}, active = true;
                CREATE ONLY thread:${threadId} SET user = ${admin.user.id}, content = "Thread pin moderation test.";
                CREATE ONLY gallery:${galleryId} SET user = ${admin.user.id}, description = "Gallery pin moderation test.", images = [];
                CREATE ONLY gallery:${unmoderatedGalleryId} SET user = ${admin.user.id}, description = "Unmoderated gallery pin test.", images = [];
                CREATE moderation SET subject = thread:${threadId}, locked = "item", slowed = 30;
                CREATE moderation SET subject = gallery:${galleryId}, locked = "item", slowed = 45;
                CREATE pin SET item = thread:${threadId}, user = ${admin.user.id}, active = true;
                CREATE pin SET item = gallery:${galleryId}, user = ${admin.user.id}, active = true;
                CREATE pin SET item = gallery:${unmoderatedGalleryId}, user = ${admin.user.id}, active = true;
                CREATE pin SET item = thread:${threadId}, user = ${admin.user.id}, scope = "topic", topic = topic:${topicId}, active = true;
                CREATE pin SET item = gallery:${galleryId}, user = ${admin.user.id}, scope = "topic", topic = topic:${topicId}, active = true;
                CREATE pin SET item = gallery:${unmoderatedGalleryId}, user = ${admin.user.id}, scope = "topic", topic = topic:${topicId}, active = true;
            `)

            const posts = await admin.fetch<Page<PostPreview>>("/api/post?sortBy=new")
            const postPreview = posts.items.find(item => item.id === post.id)
            expect(postPreview).toMatchObject({ content: expectedContent, moderation: { locked: "item" } })
            expect(Object.keys(postPreview!.user).sort()).toEqual(["id", "name", "roles"])

            const topicFeed = await admin.fetch<Page<Sortable>>(`/api/topic/${topicId}/feed?sortBy=new`)
            expect(topicFeed.items.find(item => item.id === post.id)).toMatchObject({
                content: expectedContent,
                user: { id: admin.user.id, name: admin.user.name, roles: admin.user.roles },
                moderation: { locked: "item" },
            })

            const userFeed = await admin.fetch<Page<Sortable>>(`/api/user/${extractId(admin.user.id)}/feed?sortBy=new`)
            expect(userFeed.items.find(item => item.id === post.id)).toMatchObject({
                content: expectedContent,
                user: { id: admin.user.id, name: admin.user.name, roles: admin.user.roles },
                moderation: { locked: "item" },
            })

            const feed = await admin.fetch<Page<PostPreview>>("/api/feed/popular?sortBy=new&pageSize=50")
            expect(feed.items.find(item => item.id === post.id)).toMatchObject({
                content: expectedContent,
                user: { id: admin.user.id, name: admin.user.name, roles: admin.user.roles },
                moderation: { locked: "item" },
            })

            const searchResults = await admin.fetch<Page<SearchResult>>(`/api/feed/search?text=${encodeURIComponent(searchTerm)}`)
            expect(searchResults.items.find(item => item.id === post.id)).toMatchObject({ content: expectedContent, moderation: { locked: "item" } })

            const pins = await admin.fetch<Pin[]>("/api/feed/pinned")
            expect(pins.find(pin => pin.item.id === post.id)?.item).toMatchObject({ content: expectedContent, moderation: { locked: "item" } })
            expect(pins.find(pin => pin.item.id === `thread:${threadId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 30 },
            })
            expect(pins.find(pin => pin.item.id === `gallery:${galleryId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 45 },
            })
            expect(pins.find(pin => pin.item.id === `gallery:${unmoderatedGalleryId}`)?.item.moderation).toEqual({})

            const topicPins = await admin.fetch<Pin[]>(`/api/topic/${topicId}/pins`)
            expect(topicPins.find(pin => pin.item.id === post.id)?.item).toMatchObject({ content: expectedContent, moderation: { locked: "item" } })
            expect(topicPins.find(pin => pin.item.id === `thread:${threadId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 30 },
            })
            expect(topicPins.find(pin => pin.item.id === `gallery:${galleryId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 45 },
            })
            expect(topicPins.find(pin => pin.item.id === `gallery:${unmoderatedGalleryId}`)?.item.moderation).toEqual({})

            const managedTopicPins = await admin.fetch<Pin[]>(`/api/topic/${topicId}/pins/manage`)
            expect(managedTopicPins.find(pin => pin.item.id === post.id)?.item).toMatchObject({ content: expectedContent, moderation: { locked: "item" } })
            expect(managedTopicPins.find(pin => pin.item.id === `thread:${threadId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 30 },
            })
            expect(managedTopicPins.find(pin => pin.item.id === `gallery:${galleryId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 45 },
            })
            expect(managedTopicPins.find(pin => pin.item.id === `gallery:${unmoderatedGalleryId}`)?.item.moderation).toEqual({})

            const adminPins = await admin.fetch<Pin[]>("/api/admin/pin")
            expect(adminPins.find(pin => pin.item.id === post.id)?.item).toMatchObject({ content: expectedContent, moderation: { locked: "item" } })
            expect(adminPins.find(pin => pin.item.id === `thread:${threadId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 30 },
            })
            expect(adminPins.find(pin => pin.item.id === `gallery:${galleryId}`)?.item).toMatchObject({
                moderation: { locked: "item", slowed: 45 },
            })
            expect(adminPins.find(pin => pin.item.id === `gallery:${unmoderatedGalleryId}`)?.item.moderation).toEqual({})
        }
        finally {
            await admin.query([
                `DELETE pin WHERE item = post:${postId};`,
                `DELETE pin WHERE item = thread:${threadId};`,
                `DELETE pin WHERE item = gallery:${galleryId};`,
                `DELETE pin WHERE item = gallery:${unmoderatedGalleryId};`,
                `DELETE moderation WHERE subject = post:${postId};`,
                `DELETE moderation WHERE subject = thread:${threadId};`,
                `DELETE moderation WHERE subject = gallery:${galleryId};`,
                `DELETE notification WHERE context = post:${postId};`,
                `DELETE post:${postId};`,
                `DELETE thread:${threadId};`,
                `DELETE gallery:${galleryId};`,
                `DELETE gallery:${unmoderatedGalleryId};`,
                `DELETE topic:${topicId};`,
            ].join("\n"))
        }
    })

})
describe("post discussion controls", () => {
    it("traverses post comments and rejects hard deletion while comments remain", async () => {
        const topicId = `commentReference${uniqueTestId()}`
        const response = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: { ...postRequest, title: `Comment reference test ${uniqueTestId()}`, topics: [`topic:${topicId}`] },
        })
        expectStatus(response, 200, "post creation stage")
        const post = { id: response._data! }
        const postId = extractId(post.id)
        expect(postId).toBeDefined()

        let commentId: string | undefined
        try {
            const commentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: {
                    context: post.id,
                    replyTo: post.id,
                    content: `Comment reference ${uniqueTestId()}`,
                },
            })
            expectStatus(commentResponse, 200, "comment creation stage")
            const comment = { id: commentResponse._data! }
            commentId = extractId(comment.id)

            const commentRouteResponse = await admin.fetchRaw(`/comment/${commentId}`, { redirect: "manual" })
            expectStatus(commentRouteResponse, 302, "comment redirect stage")
            expect(commentRouteResponse.headers.get("location")).toBe(`/post/${postId}#${encodeURIComponent(comment.id)}`)

            const postWithComments = await admin.fetch<Post>(`/api/post/${postId}`)
            expect(postWithComments.comments.map(item => item.id)).toContain(comment.id)
            const commentProjection = postWithComments.comments.find(item => item.id === comment.id)!
            expect(commentProjection).toMatchObject({
                user: { id: admin.user.id, name: admin.user.name, roles: admin.user.roles },
                context: post.id,
                replyTo: post.id,
            })
            expect(Object.keys(commentProjection.user).sort()).toEqual(["id", "name", "roles"])
            expect(typeof commentProjection.context).toBe("string")
            expect(typeof commentProjection.replyTo).toBe("string")
            await expect(admin.query(`DELETE ONLY post:${postId};`)).rejects.toThrow()

            const deletePostResponse = await admin.fetchRaw(`/api/post/${postId}/delete`)
            expectStatus(deletePostResponse, 200, "post soft deletion stage")
            const deletedPost = await admin.query<Array<Array<{ status: string, topics: string[] }>>>(
                `SELECT status, topics FROM post:${postId};`,
            )
            expect(deletedPost[0]?.[0]).toMatchObject({ status: "deleted", topics: [] })
            const remainingTopics = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM topic WHERE id = topic:${topicId};`)
            expect(remainingTopics[0]).toHaveLength(0)

            const deleteCommentResponse = await admin.fetchRaw(`/api/comment/${commentId}/delete`)
            expectStatus(deleteCommentResponse, 200, "comment deletion stage")

            const postWithoutComments = await admin.fetch<Post>(`/api/post/${postId}`)
            expect(postWithoutComments.comments).toHaveLength(0)
        }
        finally {
            await admin.query([
                ...(commentId ? [`DELETE notification WHERE context = comment:${commentId};`] : []),
                ...(commentId ? [`DELETE comment:${commentId};`] : []),
                `DELETE post:${postId};`,
                `DELETE notification WHERE context = post:${postId};`,
                `DELETE topic:${topicId};`,
            ].join("\n"))
        }
    })

    it("enforces post discussion and direct comment locks", async () => {
        const response = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: { ...postRequest, title: `Moderation lock test ${uniqueTestId()}` },
        })
        expectStatus(response, 200, "post creation stage")
        const post = { id: response._data! }
        const postId = extractId(post.id)
        expect(postId).toBeDefined()

        const commentIds: string[] = []
        try {
            await admin.query(`CREATE moderation SET subject = post:${postId}, locked = "item";`)
            const blockedDiscussionComment = await admin.fetchRaw("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: post.id, content: "This should be blocked." },
            })
            expectStatus(blockedDiscussionComment, 409, "locked discussion stage")

            await admin.query(`DELETE moderation WHERE subject = post:${postId};`)
            const parentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: post.id, content: `Lock parent ${uniqueTestId()}` },
            })
            expectStatus(parentResponse, 200, "parent comment stage")
            const parent = { id: parentResponse._data! }
            const parentId = extractId(parent.id)
            commentIds.push(parentId)

            const childResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: parent.id, content: `Lock child ${uniqueTestId()}` },
            })
            expectStatus(childResponse, 200, "child comment stage")
            const child = { id: childResponse._data! }
            const childId = extractId(child.id)
            commentIds.push(childId)

            await admin.query(`CREATE moderation SET subject = comment:${parentId}, locked = "item";`)
            const blockedDirectReply = await admin.fetchRaw("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: parent.id, content: "This direct reply should be blocked." },
            })
            expectStatus(blockedDirectReply, 409, "locked comment stage")

            const allowedDescendantReply = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: child.id, content: `Allowed descendant ${uniqueTestId()}` },
            })
            expectStatus(allowedDescendantReply, 200, "direct-only comment lock stage")
            commentIds.push(extractId(allowedDescendantReply._data!))
        }
        finally {
            await admin.query([
                `DELETE moderation WHERE subject = post:${postId} OR subject IN [${commentIds.map(id => `comment:${id}`).join(", ")}];`,
                ...(commentIds.length ? [`DELETE notification WHERE context IN [${commentIds.map(id => `comment:${id}`).join(", ")}];`] : []),
                ...commentIds.reverse().map(id => `DELETE comment:${id};`),
                `DELETE notification WHERE context = post:${postId};`,
                `DELETE post:${postId};`,
            ].join("\n"))
        }
    })

    it("enforces per-user discussion slow mode for nested and concurrent comments", async () => {
        const firstPostId = `slowModePost${uniqueTestId()}`
        const secondPostId = `slowModeConcurrent${uniqueTestId()}`
        const commentIds: string[] = []

        try {
            await admin.query(`
                CREATE ONLY post:${firstPostId} SET user = ${admin.user.id}, title = "Slow mode discussion", content = "Comment cooldown test.";
                CREATE moderation SET subject = post:${firstPostId}, slowed = 30;
            `)

            const firstCommentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: `post:${firstPostId}`, replyTo: `post:${firstPostId}`, content: `First slow comment ${uniqueTestId()}` },
            })
            expectStatus(firstCommentResponse, 200, "first comment stage")
            const firstComment = { id: firstCommentResponse._data! }
            commentIds.push(extractId(firstComment.id))

            const blockedNestedReply = await admin.fetchRaw("/api/comment/add", {
                method: "POST",
                body: { context: `post:${firstPostId}`, replyTo: firstComment.id, content: "This nested reply is too soon." },
            })
            expectStatus(blockedNestedReply, 429, "same-user nested cooldown stage")

            const otherUserResponse = await otherCommenter.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: `post:${firstPostId}`, replyTo: firstComment.id, content: `Other user slow comment ${uniqueTestId()}` },
            })
            expectStatus(otherUserResponse, 200, "per-user cooldown isolation stage")
            commentIds.push(extractId(otherUserResponse._data!))

            await admin.query(`
                CREATE ONLY post:${secondPostId} SET user = ${admin.user.id}, title = "Concurrent slow mode", content = "Concurrent comment cooldown test.";
                CREATE moderation SET subject = post:${secondPostId}, slowed = 30;
            `)
            const concurrentResponses = await Promise.all([
                admin.fetchRaw("/api/comment/add", {
                    method: "POST",
                    body: { context: `post:${secondPostId}`, replyTo: `post:${secondPostId}`, content: `Concurrent comment A ${uniqueTestId()}` },
                }),
                admin.fetchRaw("/api/comment/add", {
                    method: "POST",
                    body: { context: `post:${secondPostId}`, replyTo: `post:${secondPostId}`, content: `Concurrent comment B ${uniqueTestId()}` },
                }),
            ])
            for (const response of concurrentResponses) {
                if (response.status === 200) commentIds.push(extractId(response._data!))
            }
            expect(concurrentResponses.every(response => response.status === 200 || response.status === 429)).toBe(true)
            expect(concurrentResponses.some(response => response.status === 200)).toBe(true)

            const blockedAfterConcurrentSubmissions = await admin.fetchRaw("/api/comment/add", {
                method: "POST",
                body: { context: `post:${secondPostId}`, replyTo: `post:${secondPostId}`, content: "This comment is still within the cooldown." },
            })
            expectStatus(blockedAfterConcurrentSubmissions, 429, "post-concurrency cooldown stage")
        }
        finally {
            await admin.query([
                ...(commentIds.length ? [`DELETE notification WHERE context IN [${commentIds.map(id => `comment:${id}`).join(", ")}];`] : []),
                `DELETE notification WHERE context IN [post:${firstPostId}, post:${secondPostId}];`,
                ...commentIds.map(id => `DELETE comment:${id};`),
                `DELETE moderation WHERE subject IN [post:${firstPostId}, post:${secondPostId}];`,
                `DELETE post:${firstPostId};`,
                `DELETE post:${secondPostId};`,
            ].join("\n"))
        }
    })
})