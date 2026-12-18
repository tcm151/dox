import { expect, it } from "vitest"
import type { Comment, Post } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expectStatus, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")

it("rejects attachments on thread quotes", async () => {
    const response = await admin.fetchRaw("/api/thread/bodyShapeCheck/quote", {
        method: "POST",
        body: { content: "A quote", images: [] },
    })

    expectStatus(response, 400)
    expect(response._data).toMatchObject({ message: "images: is not an allowed field" })
})

it("rejects unsupported discussion and parent record types before creating a comment", async () => {
    const response = await admin.fetchRaw("/api/comment/add", {
        method: "POST",
        body: {
            context: "comment:bodyShapeCheck",
            replyTo: "thread:bodyShapeCheck",
            content: "A comment",
        },
    })

    expectStatus(response, 400)
    expect(response._data).toMatchObject({
        message: "context: must be a post, link, gallery, or recording record ID. replyTo: must be a post, link, gallery, recording, or comment record ID",
    })
})

it("validates post, thread, and comment edits before writing", async () => {
    const suffix = uniqueTestId()
    let postId: string | undefined
    let threadId: string | undefined
    let commentId: string | undefined

    try {
        const postResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: { title: `Edit validation ${suffix}`, content: "Initial post content.", topics: [], images: [] },
        })
        expectStatus(postResponse, 200, "post creation stage")
        postId = extractId(postResponse._data!)

        threadId = `threadEdit${suffix}`
        await admin.query(`
            CREATE ONLY thread:${threadId} SET
                user = ${admin.user.id},
                content = "Initial thread content.",
                topics = [],
                images = [];
        `)

        const commentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
            method: "POST",
            body: { context: `post:${postId}`, replyTo: `post:${postId}`, content: "Initial comment content." },
        })
        expectStatus(commentResponse, 200, "comment creation stage")
        commentId = extractId(commentResponse._data!)

        const invalidBody = await admin.fetchRaw(`/api/post/${postId}/edit`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "null",
        })
        expectStatus(invalidBody, 400, "non-object edit request")
        expect(invalidBody._data).toMatchObject({ message: "must be an object" })

        for (const [path, name] of [
            [`/api/post/${postId}/edit`, "post"],
            [`/api/thread/${threadId}/edit`, "thread"],
            [`/api/comment/${commentId}/edit`, "comment"],
        ]) {
            const response = await admin.fetchRaw(path, {
                method: "POST",
                body: { content: null },
            })
            expectStatus(response, 400, `${name} content type validation stage`)
            expect(JSON.stringify(response._data)).toContain("content: must be a string")
        }

        const shortThreadResponse = await admin.fetchRaw(`/api/thread/${threadId}/edit`, {
            method: "POST",
            body: { content: " abc " },
        })
        expectStatus(shortThreadResponse, 400, "thread minimum length validation stage")
        expect(JSON.stringify(shortThreadResponse._data)).toContain("content: must be at least 4 characters after trimming")

        const longThreadResponse = await admin.fetchRaw(`/api/thread/${threadId}/edit`, {
            method: "POST",
            body: { content: "x".repeat(513) },
        })
        expectStatus(longThreadResponse, 400, "thread maximum length validation stage")
        expect(JSON.stringify(longThreadResponse._data)).toContain("content: must be no more than 512 characters")

        const minThreadResponse = await admin.fetchRaw(`/api/thread/${threadId}/edit`, {
            method: "POST",
            body: { content: "x".repeat(4) },
        })
        expectStatus(minThreadResponse, 200, "thread minimum boundary stage")

        const maxThreadResponse = await admin.fetchRaw(`/api/thread/${threadId}/edit`, {
            method: "POST",
            body: { content: "x".repeat(512) },
        })
        expectStatus(maxThreadResponse, 200, "thread maximum boundary stage")

        const emptyPostResponse = await admin.fetchRaw(`/api/post/${postId}/edit`, {
            method: "POST",
            body: { content: "" },
        })
        expectStatus(emptyPostResponse, 200, "post empty content compatibility stage")

        const emptyCommentResponse = await admin.fetchRaw(`/api/comment/${commentId}/edit`, {
            method: "POST",
            body: { content: "" },
        })
        expectStatus(emptyCommentResponse, 200, "comment empty content compatibility stage")

        expect((await admin.query<string[]>(`SELECT VALUE content FROM ONLY post:${postId};`))[0]).toBe("")
        expect((await admin.query<string[]>(`SELECT VALUE content FROM ONLY thread:${threadId};`))[0]).toBe("x".repeat(512))
        expect((await admin.query<string[]>(`SELECT VALUE content FROM ONLY comment:${commentId};`))[0]).toBe("")
    }
    finally {
        await admin.query([
            ...(commentId ? [`DELETE notification WHERE context = comment:${commentId};`, `DELETE comment:${commentId};`] : []),
            ...(postId ? [`DELETE notification WHERE context = post:${postId};`, `DELETE post:${postId};`] : []),
            ...(threadId ? [`DELETE notification WHERE context = thread:${threadId};`, `DELETE thread:${threadId};`] : []),
        ].join("\n"))
    }
})
