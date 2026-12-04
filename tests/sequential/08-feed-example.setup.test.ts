import { expect, it } from "vitest"
import type { Comment, Post, Thread } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expectStatus, grabExampleServer, grabUser } from "../utils/test-server"

const exampleServer = await grabExampleServer("default")
const admin = await grabUser("admin")
const postAuthor = exampleServer.users.postAuthor
const threadAuthor = exampleServer.users.threadAuthor

it("seeds representative feed content for browser tests", async () => {
    const postResponse = await postAuthor.fetchRaw<Post["id"]>("/api/post/add", {
        method: "POST",
        body: {
            title: "Browser suite sample post",
            content: "A representative post seeded for browser integration tests.",
            topics: [],
            images: [],
        },
    })
    expectStatus(postResponse, 200)
    const postId = postResponse._data!
    const post = await postAuthor.fetch<Post>(`/api/post/${extractId(postId)}`)
    expect(post.title).toBe("Browser suite sample post")

    const commentResponse = await postAuthor.fetchRaw<Comment["id"]>("/api/comment/add", {
        method: "POST",
        body: {
            context: postId,
            replyTo: postId,
            content: "A representative comment seeded for browser integration tests.",
        },
    })
    expectStatus(commentResponse, 200)
    expect(typeof commentResponse._data).toBe("string")
    await admin.query(`DELETE notification WHERE context = ${commentResponse._data!};`)

    const threadResponse = await threadAuthor.fetchRaw<Thread["id"]>("/api/thread/add", {
        method: "POST",
        body: {
            content: "A representative thread seeded for browser integration tests.",
            topics: [],
            images: [],
        },
    })
    expectStatus(threadResponse, 200)
    const thread = await threadAuthor.fetch<Thread>(`/api/thread/${extractId(threadResponse._data!)}`)
    expect(thread.content).toBe("A representative thread seeded for browser integration tests.")

    const galleryImageId = "browserSuiteSampleGallery"
    await admin.query(`CREATE ONLY media:${galleryImageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "A descriptive browser fixture image.", visits = 1;`)
    const galleryResponse = await admin.fetchRaw("/api/gallery/publish", {
        method: "POST",
        body: { images: [`media:${galleryImageId}`], title: "Browser sample gallery", description: "Browser suite sample gallery", topics: [] },
    })
    expectStatus(galleryResponse, 200)
})