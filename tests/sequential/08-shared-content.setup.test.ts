import { expect } from "vitest"
import { extractId } from "../../shared/utils/records"
import { expectStatus, grabExampleServer, grabUser, stashExampleData } from "../utils/test-server"
import type { Comment, Gallery, Image, Link, Page, Post, Thread, Topic } from "../../shared/types"
import { test as it } from "../utils/vitest-fixtures"
import { uniqueTestId } from "../utils/test-data"

const exampleServer = await grabExampleServer("default")
const admin = await grabUser("admin")
const postAuthor = exampleServer.users.postAuthor
const threadAuthor = exampleServer.users.threadAuthor
const commentAuthor = exampleServer.users.commentAuthor

it("seeds representative shared content", async ({ appSettings }) => {
    expectStatus(await appSettings.update({
        ...appSettings.original,
        threads: { ...appSettings.original.threads, enabled: true },
    }), 200, "enable threads for shared-content fixtures")

    const suffix = uniqueTestId(12)
    const topicIds: Topic["id"][] = [
        `topic:browserSuiteSampleA${suffix}`,
        `topic:browserSuiteSampleB${suffix}`,
    ]
    const postIds: Post["id"][] = []
    const commentIds: Comment["id"][] = []
    const threadIds: Thread["id"][] = []
    const linkIds: Link["id"][] = []

    await admin.query(topicIds.map(topicId => `CREATE ONLY ${topicId};`).join("\n"))

    for (const [index, topicId] of topicIds.entries()) {
        const postTitle = index === 0 ? "Browser suite sample post" : "Another representative browser post"
        const postContent = index === 0
            ? "A representative post seeded for browser integration tests."
            : "A second representative post seeded for browser integration tests."
        const threadContent = index === 0
            ? "A representative thread seeded for browser integration tests."
            : "A second representative thread seeded for browser integration tests."
        const postResponse = await postAuthor.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: {
                title: postTitle,
                content: postContent,
                topics: [topicId],
                images: [],
            },
        })
        expectStatus(postResponse, 200)
        const postId = postResponse._data!
        postIds.push(postId)
        const post = await postAuthor.fetch<Post>(`/api/post/${extractId(postId)}`)
        expect(post.title).toBe(postTitle)
        expect(post.content).toBe(postContent)
        expect(post.topics).toContain(topicId)

        const commentContent = index === 0
            ? "A representative comment seeded for browser integration tests."
            : "A second representative comment seeded for browser integration tests."
        const commentResponse = await postAuthor.fetchRaw<Comment["id"]>("/api/comment/add", {
            method: "POST",
            body: {
                context: postId,
                replyTo: postId,
                content: commentContent,
            },
        })
        expectStatus(commentResponse, 200)
        commentIds.push(commentResponse._data!)
        await admin.query(`DELETE notification WHERE context = ${commentResponse._data!};`)

        const threadResponse = await threadAuthor.fetchRaw<Thread["id"]>("/api/thread/add", {
            method: "POST",
            body: {
                content: threadContent,
                topics: [topicId],
                images: [],
            },
        })
        expectStatus(threadResponse, 200)
        const threadId = threadResponse._data!
        threadIds.push(threadId)
        const thread = await threadAuthor.fetch<Thread>(`/api/thread/${extractId(threadId)}`)
        expect(thread.content).toBe(threadContent)
        expect(thread.topics).toContain(topicId)

        const linkAuthor = commentAuthor
        const linkResponse = await linkAuthor.fetchRaw<Link["id"]>("/api/link/add", {
            method: "POST",
            body: {
                title: `Browser suite sample link ${index + 1}`,
                url: `https://example.invalid/browser-suite-sample-link-${index + 1}`,
                topics: [topicId],
            },
        })
        expectStatus(linkResponse, 200)
        const linkId = linkResponse._data!
        linkIds.push(linkId)
        const link = await linkAuthor.fetch<Link>(`/api/link/${extractId(linkId)}`)
        expect(link.topics).toContain(topicId)
    }

    const imageKeys = ["browserSuiteSampleGallery", "browserSuiteSampleGalleryTwo"]
    const imageIds: Image["id"][] = imageKeys.map(key => `media:${key}`)
    const galleryIds: Gallery["id"][] = []
    for (const [index, imageId] of imageIds.entries()) {
        await admin.query(`CREATE ONLY ${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "${index === 0 ? "A descriptive browser fixture image." : "A second descriptive browser fixture image."}", visits = 1;`)
        const galleryResponse = await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: {
                images: [imageId],
                title: `Browser sample gallery ${index + 1}`,
                description: `Browser suite sample gallery ${index + 1}`,
                topics: [topicIds[index]],
            },
        })
        expectStatus(galleryResponse, 200)
    }

    const galleryPage = await admin.fetch<Page<Gallery>>("/api/gallery")
    for (const imageId of imageIds) {
        const gallery = galleryPage.items.find(item => item.images.some(image => image.id === imageId))
        expect(gallery).toBeDefined()
        galleryIds.push(gallery!.id)
    }

    await stashExampleData("default", {
        topics: topicIds,
        posts: postIds,
        comments: commentIds,
        threads: threadIds,
        links: linkIds,
        galleries: galleryIds,
        images: imageIds,
    })
}, 30_000)
