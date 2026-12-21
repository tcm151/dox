import { describe, expect, it } from "vitest"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { extractId } from "../../shared/utils/records"
import type { Comment, Draft, Page, Gallery, Topic } from "../../shared/types"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const member = exampleServer.users.sampleUser01

describe("gallery publication", () => {
    it("does not expose standalone image discovery", async () => {
        const response = await fetch("/api/image")
        expect(response.ok).toBe(false)
    })

    it("treats invalid optional gallery-feed authentication as anonymous", async () => {
        const response = await fetch("/api/gallery", {
            headers: { Authorization: `session:expiredGallery${uniqueTestId()}` },
        })
        expectStatus(response, 200)
    })

    it("distinguishes missing images from images owned by another user", async () => {
        const imageId = `foreignGalleryImage${uniqueTestId()}`
        const publish = () => admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: { images: [`media:${imageId}`], title: "Foreign image", description: "", topics: [] },
        })

        try {
            expectStatus(await publish(), 404)
            await admin.query(`CREATE ONLY media:${imageId} SET user = ${member.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)

            expectStatus(await publish(), 403)
        }
        finally {
            await admin.query(`DELETE media:${imageId};`)
        }
    })

    it("allows other users to attach an image only after gallery publication", async () => {
        const imageId = `galleryAttachment${uniqueTestId()}`
        let galleryId: string | undefined
        let postId: string | undefined
        let draftId: string | undefined

        try {
            await admin.query(`CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)

            const unpublishedPostResponse = await member.fetchRaw("/api/post/add", {
                method: "POST",
                body: { title: "Unpublished image", content: "This should be rejected.", topics: [], images: [`media:${imageId}`] },
            })
            expectStatus(unpublishedPostResponse, 403)

            const unpublishedDraftResponse = await member.fetchRaw("/api/profile/drafts/add", {
                method: "POST",
                body: {
                    title: `Unpublished image draft ${imageId}`,
                    content: "This should be rejected.",
                    topics: [],
                    images: [`media:${imageId}`],
                },
            })
            expectStatus(unpublishedDraftResponse, 403)

            const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
                method: "POST",
                body: { images: [`media:${imageId}`], title: "Attachment gallery", description: "", topics: [] },
            })
            expectStatus(publishResponse, 200)
            const galleries = await admin.fetch<Page<Gallery>>("/api/gallery")
            const gallery = galleries.items.find(item => item.images.some(image => image.id === `media:${imageId}`))
            expect(gallery).toBeDefined()
            galleryId = extractId(gallery!.id)

            const publishedPostResponse = await member.fetchRaw("/api/post/add", {
                method: "POST",
                body: { title: "Published image", content: "This attachment is allowed.", topics: [], images: [`media:${imageId}`] },
            })
            expectStatus(publishedPostResponse, 200)
            postId = extractId(publishedPostResponse._data!)

            const publishedDraftResponse = await member.fetchRaw<Draft>("/api/profile/drafts/add", {
                method: "POST",
                body: {
                    title: `Published image draft ${imageId}`,
                    content: "This attachment is allowed.",
                    topics: [],
                    images: [`media:${imageId}`],
                },
            })
            expectStatus(publishedDraftResponse, 200)
            draftId = extractId(publishedDraftResponse._data!.id)
        }
        finally {
            await admin.query([
                ...(draftId ? [`DELETE draft:${draftId};`] : []),
                ...(postId ? [`DELETE post:${postId};`] : []),
                ...(galleryId ? [`DELETE gallery:${galleryId};`] : []),
                `DELETE media:${imageId};`,
            ].join("\n"))
        }
    })

})
describe("gallery management", () => {
    it("returns gallery details, increments visits, and denies deletion by a non-owner", async () => {
        const imageId = `galleryDetail${uniqueTestId()}`
        const imageDescription = `Gallery image description ${uniqueTestId()}`
        const description = `Gallery detail test ${uniqueTestId()}`
        let galleryId: string | undefined

        try {
            await admin.query(`CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "${imageDescription}", visits = 1;`)

            const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
                method: "POST",
                body: { images: [`media:${imageId}`], title: "Gallery detail", description, topics: [] },
            })
            expectStatus(publishResponse, 200)

            const galleriesResponse = await fetch("/api/gallery")
            expectStatus(galleriesResponse, 200)
            const galleries = (await galleriesResponse.json() as Page<Gallery>).items
            const gallery = galleries.find(item => item.images.some(image => image.id === `media:${imageId}`))
            expect(gallery).toBeDefined()
            galleryId = extractId(gallery!.id)
            expect(gallery!.images.find(image => image.id === `media:${imageId}`)?.description).toBe(imageDescription)

            const detailResponse = await fetch(`/api/gallery/${galleryId}`)
            expectStatus(detailResponse, 200, await detailResponse.clone().text())
            const detail = await detailResponse.json() as Gallery
            expect(detail.description).toBe(description)
            expect(detail.images.map(image => image.id)).toContain(`media:${imageId}`)
            expect(detail.images.find(image => image.id === `media:${imageId}`)?.description).toBe(imageDescription)
            expect(detail.user.id).toBe(admin.user.id)

            const visitResponse = await fetch(`/api/gallery/${galleryId}/visit`)
            expectStatus(visitResponse, 200, await visitResponse.clone().text())
            expect(await visitResponse.json()).toBe(detail.visits + 1)

            const deniedDeleteResponse = await member.fetchRaw(`/api/gallery/${galleryId}/delete`)
            expectStatus(deniedDeleteResponse, 403)
        }
        finally {
            await admin.query(`${galleryId ? `DELETE gallery:${galleryId};` : ""} DELETE media:${imageId}; DELETE mediaTrash:${imageId};`)
        }
    })

    it("allows owners to edit gallery descriptions and denies other users", async () => {
        const imageId = `galleryEdit${uniqueTestId()}`
        const description = `Original gallery description ${uniqueTestId()}`
        const updatedDescription = `Updated gallery description ${uniqueTestId()}`
        let galleryId: string | undefined

        try {
            await admin.query(`CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)
            expectStatus(await admin.fetchRaw("/api/gallery/publish", {
                method: "POST",
                body: { images: [`media:${imageId}`], title: "Gallery edit", description, topics: [] },
            }), 200)

            const galleries = await admin.fetch<Page<Gallery>>("/api/gallery")
            const gallery = galleries.items.find(item => item.images.some(image => image.id === `media:${imageId}`))
            expect(gallery).toBeDefined()
            galleryId = extractId(gallery!.id)

            const endpoint = `/api/gallery/${galleryId}/edit`
            const denied = await member.fetchRaw(endpoint, { method: "POST", body: { description: updatedDescription } })
            expectStatus(denied, 403)

            const invalid = await admin.fetchRaw(endpoint, { method: "POST", body: { description: 123 } })
            expectStatus(invalid, 400)

            const edit = await admin.fetchRaw(endpoint, { method: "POST", body: { description: updatedDescription } })
            expectStatus(edit, 200)
            expect((await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)).description).toBe(updatedDescription)
        }
        finally {
            await admin.query([...(galleryId ? [`DELETE gallery:${galleryId};`] : []), `DELETE media:${imageId};`, `DELETE mediaTrash:${imageId};`].join("\n"))
        }
    })

    it("allows admins to add gallery tags and denies regular members", async () => {
        const imageId = `galleryTag${uniqueTestId()}`
        const description = `Gallery tag permissions ${uniqueTestId()}`
        const regularUser = exampleServer.users.commentAuthor
        let galleryId: string | undefined

        try {
            await admin.query(`CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)

            const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
                method: "POST",
                body: { images: [`media:${imageId}`], title: "Gallery tags", description, topics: [], tags: ["spoiler"] },
            })
            expectStatus(publishResponse, 200, "gallery publication stage")

            const galleries = await admin.fetch<Page<Gallery>>("/api/gallery")
            const gallery = galleries.items.find(item => item.images.some(image => image.id === `media:${imageId}`))
            expect(gallery).toBeDefined()
            galleryId = extractId(gallery!.id)

            const deniedResponse = await regularUser.fetchRaw(`/api/gallery/${galleryId}/tag/add`, {
                method: "POST",
                body: { tag: "nsfw" },
            })
            expectStatus(deniedResponse, 403, "member authorization stage")

            const addResponse = await admin.fetchRaw(`/api/gallery/${galleryId}/tag/add`, {
                method: "POST",
                body: { tag: "nsfw" },
            })
            expectStatus(addResponse, 204, "admin tag addition stage")
            expect((await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)).tags).toEqual(["spoiler", "nsfw"])
        }
        finally {
            await admin.query([
                ...(galleryId ? [`DELETE gallery:${galleryId};`] : []),
                `DELETE media:${imageId};`,
                `DELETE mediaTrash:${imageId};`,
            ].join("\n"))
        }
    })
})

it("rejects gallery publishing without images", async () => {
    const description = `empty gallery ${uniqueTestId()}`

    const response = await admin.fetchRaw("/api/gallery/publish", {
        method: "POST",
        body: { images: [], title: "Empty gallery", description, topics: [] },
    })
    expectStatus(response, 400)
    expect(response._data).toMatchObject({ message: "images: must have a length of at least 1" })

    const galleries = await admin.fetch<Page<Gallery>>("/api/gallery")
    expect(galleries.items.some(gallery => gallery.description === description)).toBe(false)
})

it("reports invalid gallery image and topic record types by index", async () => {
    const response = await admin.fetchRaw("/api/gallery/publish", {
        method: "POST",
        body: {
            title: "Invalid gallery records",
            description: "",
            images: ["topic:not-an-image"],
            topics: ["media:not-a-topic"],
        },
    })
    expectStatus(response, 400)
    expect(response._data).toMatchObject({
        message: "images[0]: must be a media record ID. topics[0]: must be a topic record ID",
    })
})

it("prunes only topics without remaining content or moderators after a gallery is deleted", async () => {
    const topicId = `galleryOnly${uniqueTestId()}`
    const sharedTopicId = `galleryShared${uniqueTestId()}`
    const moderatedTopicId = `galleryModerated${uniqueTestId()}`
    const postId = `galleryTopicPost${uniqueTestId()}`
    const imageId = `topicCleanup${uniqueTestId()}`
    const otherImageId = `topicCleanupOther${uniqueTestId()}`
    let galleryId: string | undefined

    try {
        await admin.query(`
            CREATE ONLY topic:${topicId};
            CREATE ONLY topic:${sharedTopicId};
            CREATE ONLY topic:${moderatedTopicId} SET moderators = [${admin.user.id}];
            CREATE ONLY post:${postId} SET
                user = ${admin.user.id},
                title = "Topic cleanup post",
                content = "A post keeps this topic active.",
                topics = [topic:${sharedTopicId}];
            UPDATE topic:${sharedTopicId} SET moderation = { maxPostInterval: 0, priorityReportThreshold: 5 };
            CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;
            CREATE ONLY media:${otherImageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;
        `)

        const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: {
                images: [`media:${imageId}`, `media:${otherImageId}`],
                title: "Topic cleanup gallery",
                description: "",
                topics: [`topic:${topicId}`, `topic:${sharedTopicId}`, `topic:${moderatedTopicId}`],
            },
        })
        expectStatus(publishResponse, 200)

        const publishedTopicResponse = await fetch(`/api/topic/${topicId}`)
        expectStatus(publishedTopicResponse, 200, await publishedTopicResponse.clone().text())
        const publishedTopic = await publishedTopicResponse.json() as Topic
        expect(publishedTopic.galleries).toHaveLength(1)
        expect(publishedTopic.galleries[0].images).toHaveLength(2)
        expect(publishedTopic.galleries[0].images.map(image => image.id)).toContain(`media:${imageId}`)
        expect(publishedTopic.galleries[0].images.map(image => image.id)).toContain(`media:${otherImageId}`)
        galleryId = extractId(publishedTopic.galleries[0].id)

        const firstDeleteResponse = await admin.fetchRaw(`/api/image/${imageId}/delete`)
        expectStatus(firstDeleteResponse, 409)

        const deleteGalleryResponse = await admin.fetchRaw(`/api/gallery/${galleryId}/delete`)
        expectStatus(deleteGalleryResponse, 200)

        for (const image of [imageId, otherImageId]) {
            const deleteImageResponse = await admin.fetchRaw(`/api/image/${image}/delete`)
            expectStatus(deleteImageResponse, 200)
        }

        const topicsAfterGalleryDeleteResponse = await fetch("/api/topic")
        expectStatus(topicsAfterGalleryDeleteResponse, 200)
        const topicsAfterGalleryDelete = await topicsAfterGalleryDeleteResponse.json() as Topic[]
        expect(topicsAfterGalleryDelete.some(topic => topic.id === `topic:${topicId}`)).toBe(false)
        expect(topicsAfterGalleryDelete.some(topic => topic.id === `topic:${sharedTopicId}`)).toBe(true)
        expect(topicsAfterGalleryDelete.some(topic => topic.id === `topic:${moderatedTopicId}`)).toBe(true)

        const deletePostResponse = await admin.fetchRaw(`/api/post/${postId}/delete`)
        expectStatus(deletePostResponse, 200)
        const topicsAfterPostDeleteResponse = await fetch("/api/topic")
        expectStatus(topicsAfterPostDeleteResponse, 200)
        const topicsAfterPostDelete = await topicsAfterPostDeleteResponse.json() as Topic[]
        expect(topicsAfterPostDelete.some(topic => topic.id === `topic:${sharedTopicId}`)).toBe(false)
        expect(topicsAfterPostDelete.some(topic => topic.id === `topic:${moderatedTopicId}`)).toBe(true)
    }
    finally {
        const statements = [
            `DELETE post:${postId};`,
            ...(galleryId ? [`DELETE gallery:${galleryId};`] : []),
            `DELETE gallery WHERE topics CONTAINS topic:${topicId};`,
            `DELETE media:${imageId};`,
            `DELETE media:${otherImageId};`,
            `DELETE mediaTrash:${imageId};`,
            `DELETE mediaTrash:${otherImageId};`,
            `DELETE topic:${topicId};`,
            `DELETE topic:${sharedTopicId};`,
            `DELETE topic:${moderatedTopicId};`,
        ]
        await admin.query(statements.join(" "))
    }
})

it("supports gallery comments, replies, retrieval, and reference-protected deletion", async () => {
    const imageId = `galleryComments${uniqueTestId()}`
    const description = `Gallery comments ${uniqueTestId()}`
    let galleryId: string | undefined
    let commentId: string | undefined
    let replyId: string | undefined

    try {
        await admin.query(`CREATE ONLY media:${imageId} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)
        const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: { images: [`media:${imageId}`], title: "Gallery comments", description, topics: [] },
        })
        expectStatus(publishResponse, 200, "gallery publication stage")

        const galleries = await admin.fetch<Page<Gallery>>("/api/gallery")
        const gallery = galleries.items.find(item => item.images.some(image => image.id === `media:${imageId}`))
        expect(gallery).toBeDefined()
        galleryId = extractId(gallery!.id)

        const commentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
            method: "POST",
            body: { context: gallery!.id, replyTo: gallery!.id, content: `Gallery comment ${uniqueTestId()}` },
        })
        expectStatus(commentResponse, 200, "gallery comment creation stage")
        const commentIdValue = commentResponse._data!
        commentId = extractId(commentIdValue)

        const replyResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
            method: "POST",
            body: { context: gallery!.id, replyTo: commentIdValue, content: `Gallery reply ${uniqueTestId()}` },
        })
        expectStatus(replyResponse, 200, "gallery comment reply stage")
        const replyIdValue = replyResponse._data!
        replyId = extractId(replyIdValue)

        await admin.query(`
            UPDATE comment:${commentId} SET time = time::now() - 2s;
            UPDATE comment:${replyId} SET time = time::now() - 1s;
        `)
        const detail = await admin.fetch<Gallery>(`/api/gallery/${galleryId}?sortBy=new`)
        expect(detail.comments.map(item => item.id)).toEqual([replyIdValue, commentIdValue])
        expect(detail.comments[0]?.user.id).toBe(admin.user.id)
        expect(detail.comments[0]?.context).toBe(gallery!.id)
        expect(detail.comments[0]?.replyTo).toBe(commentIdValue)
        expect(detail.comments[1]?.user.id).toBe(admin.user.id)
        expect(detail.comments[1]?.context).toBe(gallery!.id)
        await expect(admin.query(`DELETE ONLY gallery:${galleryId};`)).rejects.toThrow()
        expectStatus(await admin.fetchRaw(`/api/gallery/${galleryId}/delete`), 409, "reject gallery deletion with comments")
        const keptGallery = await admin.fetch<Gallery>(`/api/gallery/${galleryId}?sortBy=new`)
        expect(keptGallery.status).toBe("active")
        expect(keptGallery.comments.map(item => item.id)).toEqual([replyIdValue, commentIdValue])

        const editedContent = `Edited gallery comment ${uniqueTestId()}`
        expectStatus(await admin.fetchRaw(`/api/comment/${commentId}/edit`, {
            method: "POST",
            body: { content: editedContent },
        }), 200, "gallery comment edit stage")
        const editedDetail = await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)
        const editedComment = editedDetail.comments.find(item => item.id === commentIdValue)
        expect(editedComment).toMatchObject({ content: editedContent, edited: true })
        expect(editedComment?.timeEdited).toBeTruthy()

        expectStatus(await admin.fetchRaw(`/api/comment/${commentId}/delete`), 200, "parent comment soft deletion stage")
        const deletedComment = (await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)).comments.find(item => item.id === commentIdValue)
        expect(deletedComment?.status).toBe("deleted")
        expectStatus(await admin.fetchRaw(`/api/comment/${replyId}/delete`), 200, "reply deletion stage")
        expectStatus(await admin.fetchRaw(`/api/comment/${commentId}/delete`), 200, "parent comment deletion stage")

        const emptyDetail = await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)
        expect(emptyDetail.comments).toHaveLength(0)
        expectStatus(await admin.fetchRaw(`/api/gallery/${galleryId}/delete`), 200, "gallery deletion stage")
    }
    finally {
        await admin.query([
            ...(replyId ? [`DELETE notification WHERE context = comment:${replyId};`] : []),
            ...(replyId ? [`DELETE comment:${replyId};`] : []),
            ...(commentId ? [`DELETE notification WHERE context = comment:${commentId};`] : []),
            ...(commentId ? [`DELETE comment:${commentId};`] : []),
            ...(galleryId ? [`DELETE gallery:${galleryId};`] : []),
            `DELETE media:${imageId};`,
            `DELETE mediaTrash:${imageId};`,
            ...(galleryId ? [`DELETE notification WHERE context = gallery:${galleryId};`] : []),
        ].join("\n"))
    }
})