import { describe, expect, it } from "vitest"
import type { Audio, Draft, Thread } from "../../shared/types"
import type { CreateDraftRequest } from "../../shared/types/requests"
import { extractId } from "../../shared/utils/records"
import { expectStatus, grabExampleServer, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const otherUser = exampleServer.users.commentAuthor

describe("shared editor drafts", () => {
    it("persists each editor type, protects owned media, and allows owner updates and deletion", async () => {
        const marker = uniqueTestId()
        const imageId = `draftImage${marker}`
        const audioId = `draftAudio${marker}`
        const image = `media:${imageId}`
        const audio = `media:${audioId}`
        const draftIds: string[] = []
        let quoteTargetId: string | undefined

        try {
            await admin.query(`
                CREATE ONLY ${image} SET
                    user = ${admin.user.id},
                    category = "image",
                    type = "jpeg",
                    origin = "https://example.invalid",
                    tokens = 0,
                    status = "active",
                    description = "",
                    visits = 1;
                CREATE ONLY ${audio} SET
                    user = ${admin.user.id},
                    category = "audio",
                    type = "mp3",
                    origin = "https://example.invalid",
                    tokens = 0,
                    status = "active",
                    description = "",
                    visits = 1;
            `)

            const quoteTargetResponse = await admin.fetchRaw<Thread["id"]>("/api/thread/add", {
                method: "POST",
                body: { content: `Draft quote target ${marker}`, topics: [], images: [] },
            })
            expectStatus(quoteTargetResponse, 200, "thread draft quote target creation")
            const quoteTarget = quoteTargetResponse._data
            if (!quoteTarget) throw new Error("The quote target did not return a thread ID.")
            quoteTargetId = extractId(quoteTarget)

            const cases: Array<{
                name: string
                create: CreateDraftRequest
                update: CreateDraftRequest
                expected: Partial<Draft>
                updated: Partial<Draft>
            }> = [
                {
                    name: "Post",
                    create: {
                        type: "post",
                        title: `Post draft ${marker}`,
                        content: "Post draft content.",
                        tags: ["spoiler"],
                        topics: [],
                        images: [image],
                        previewImage: image,
                    },
                    update: {
                        type: "post",
                        title: `Updated post ${marker}`,
                        content: "Updated post content.",
                        tags: ["nsfw"],
                        topics: [],
                        images: [],
                    },
                    expected: { title: `Post draft ${marker}`, content: "Post draft content.", tags: ["spoiler"], previewImage: image },
                    updated: { title: `Updated post ${marker}`, content: "Updated post content.", tags: ["nsfw"] },
                },
                {
                    name: "Link",
                    create: {
                        type: "link",
                        title: `Link draft ${marker}`,
                        description: "Link draft description.",
                        url: `https://example.invalid/${marker}`,
                        tags: ["spoiler"],
                        topics: [],
                    },
                    update: {
                        type: "link",
                        title: `Updated link ${marker}`,
                        description: "Updated link description.",
                        url: `https://example.invalid/updated-${marker}`,
                        tags: ["nsfw"],
                        topics: [],
                    },
                    expected: {
                        title: `Link draft ${marker}`,
                        description: "Link draft description.",
                        url: `https://example.invalid/${marker}`,
                    },
                    updated: {
                        title: `Updated link ${marker}`,
                        description: "Updated link description.",
                        url: `https://example.invalid/updated-${marker}`,
                    },
                },
                {
                    name: "Thread",
                    create: {
                        type: "thread",
                        content: `Thread draft ${marker}`,
                        tags: ["spoiler"],
                        topics: [],
                        images: [image],
                        quote: quoteTarget,
                    },
                    update: {
                        type: "thread",
                        content: `Updated thread ${marker}`,
                        tags: ["nsfw"],
                        topics: [],
                        images: [image],
                        quote: quoteTarget,
                    },
                    expected: { content: `Thread draft ${marker}`, quote: quoteTarget, images: [image] },
                    updated: { content: `Updated thread ${marker}`, quote: quoteTarget, images: [image] },
                },
                {
                    name: "Gallery",
                    create: {
                        type: "gallery",
                        title: `Gallery draft ${marker}`,
                        description: "Gallery draft description.",
                        tags: ["spoiler"],
                        topics: [],
                        images: [image],
                    },
                    update: {
                        type: "gallery",
                        title: `Updated gallery ${marker}`,
                        description: "Updated gallery description.",
                        tags: ["nsfw"],
                        topics: [],
                        images: [image],
                    },
                    expected: { title: `Gallery draft ${marker}`, description: "Gallery draft description.", images: [image] },
                    updated: { title: `Updated gallery ${marker}`, description: "Updated gallery description.", images: [image] },
                },
                {
                    name: "Recording",
                    create: {
                        type: "recording",
                        title: `Recording draft ${marker}`,
                        description: "Recording draft description.",
                        tags: ["spoiler"],
                        topics: [],
                        media: audio,
                    },
                    update: {
                        type: "recording",
                        title: `Updated recording ${marker}`,
                        description: "Updated recording description.",
                        tags: ["nsfw"],
                        topics: [],
                        media: audio,
                    },
                    expected: { title: `Recording draft ${marker}`, description: "Recording draft description.", media: audio },
                    updated: { title: `Updated recording ${marker}`, description: "Updated recording description.", media: audio },
                },
            ]

            for (const draftCase of cases) {
                const createdResponse = await admin.fetchRaw<Draft>("/api/profile/drafts/add", {
                    method: "POST",
                    body: draftCase.create,
                })
                expectStatus(createdResponse, 200, `${draftCase.name} draft creation`)
                const created = createdResponse._data
                if (!created) throw new Error(`${draftCase.name} draft creation returned no draft.`)
                const draftId = extractId(created.id)
                if (!draftId) throw new Error(`${draftCase.name} draft creation returned an invalid ID.`)
                draftIds.push(draftId)
                expect(created).toMatchObject({ type: draftCase.create.type, ...draftCase.expected })

                const readResponse = await admin.fetchRaw<Draft>(`/api/profile/drafts/${draftId}`)
                expectStatus(readResponse, 200, `${draftCase.name} draft read: ${JSON.stringify(readResponse._data)}`)
                expect(readResponse._data).toMatchObject({ type: draftCase.create.type, ...draftCase.expected })

                expectStatus(
                    await otherUser.fetchRaw(`/api/profile/drafts/${draftId}`),
                    403,
                    `${draftCase.name} draft ownership`,
                )
                expectStatus(
                    await otherUser.fetchRaw(`/api/profile/drafts/${draftId}/update`, {
                        method: "POST",
                        body: draftCase.update,
                    }),
                    403,
                    `${draftCase.name} draft update ownership`,
                )

                const updatedResponse = await admin.fetchRaw<Draft>(`/api/profile/drafts/${draftId}/update`, {
                    method: "POST",
                    body: draftCase.update,
                })
                expectStatus(updatedResponse, 200, `${draftCase.name} draft update`)
                expect(updatedResponse._data).toMatchObject({ type: draftCase.update.type, ...draftCase.updated })

                if (draftCase.name === "Post") {
                    expect(updatedResponse._data?.previewImage ?? undefined).toBeUndefined()
                    expectStatus(
                        await admin.fetchRaw(`/api/profile/drafts/${draftId}/update`, {
                            method: "POST",
                            body: {
                                type: "link",
                                title: `Changed type ${marker}`,
                                description: "",
                                url: "https://example.invalid",
                                topics: [],
                            },
                        }),
                        400,
                        "draft type change",
                    )
                }
            }

            const missingImageResponse = await admin.fetchRaw("/api/profile/drafts/add", {
                method: "POST",
                body: {
                    type: "post",
                    title: `Missing image ${marker}`,
                    content: "",
                    topics: [],
                    images: [`media:missingDraftImage${marker}`],
                },
            })
            expectStatus(missingImageResponse, 403, "missing draft image reference")

            const audioResponse = await admin.fetchRaw<Audio>(`/api/audio/${audioId}`)
            expectStatus(audioResponse, 200, "audio draft attachment read")
            expect(audioResponse._data).toMatchObject({ id: audio, category: "audio" })
            expectStatus(await otherUser.fetchRaw(`/api/audio/${audioId}`), 403, "audio draft attachment ownership")
            expectStatus(
                await admin.fetchRaw(`/api/media/${audioId}/delete`, { method: "POST" }),
                409,
                "attached draft audio deletion",
            )

            const recordingDraftId = draftIds[cases.findIndex(draftCase => draftCase.name === "Recording")]
            if (!recordingDraftId) throw new Error("The recording draft was not created.")
            const detachedResponse = await admin.fetchRaw<Draft>(`/api/profile/drafts/${recordingDraftId}/update`, {
                method: "POST",
                body: {
                    type: "recording",
                    title: `Updated recording ${marker}`,
                    description: "Updated recording description.",
                    tags: ["nsfw"],
                    topics: [],
                    media: undefined,
                },
            })
            expectStatus(detachedResponse, 200, "recording draft audio detach")
            expect(detachedResponse._data?.media).toBeUndefined()
            expectStatus(await admin.fetchRaw(`/api/media/${audioId}/delete`, { method: "POST" }), 200, "detached audio deletion")

            const listResponse = await admin.fetchRaw<Draft[]>("/api/profile/drafts")
            expectStatus(listResponse, 200, "draft list")
            expect(listResponse._data?.filter(draft => draftIds.includes(extractId(draft.id)))).toHaveLength(cases.length)

            for (const draftId of draftIds) {
                expectStatus(
                    await admin.fetchRaw(`/api/profile/drafts/${draftId}/delete`, { method: "POST" }),
                    200,
                    "owner draft deletion",
                )
            }
            const afterDeleteResponse = await admin.fetchRaw<Draft[]>("/api/profile/drafts")
            expectStatus(afterDeleteResponse, 200, "draft list after deletion")
            expect(afterDeleteResponse._data?.some(draft => draftIds.includes(extractId(draft.id)))).toBe(false)
        }
        finally {
            await admin.query([
                ...draftIds.map(draftId => `DELETE draft:${draftId};`),
                ...(quoteTargetId ? [`DELETE thread:${quoteTargetId};`] : []),
                `DELETE ${image};`,
                `DELETE ${audio};`,
                `DELETE mediaTrash:${audioId};`,
            ].join("\n"))
        }
    })

    it("allows blank and short titles in drafts", async () => {
        const marker = uniqueTestId()
        const drafts: Draft[] = []
        const cases: CreateDraftRequest[] = [
            { type: "post", title: "", content: "", topics: [], images: [] },
            { type: "gallery", title: "x", description: "", topics: [], images: [] },
        ]

        try {
            for (const draft of cases) {
                const response = await admin.fetchRaw<Draft>("/api/profile/drafts/add", {
                    method: "POST",
                    body: draft,
                })
                expectStatus(response, 200, `draft title ${JSON.stringify(draft.title)} (${marker})`)
                const created = response._data
                if (!created) throw new Error("Draft creation returned no record.")
                drafts.push(created)
                expect(created.title).toBe(draft.title)

                const draftId = extractId(created.id)
                const updateResponse = await admin.fetchRaw<Draft>(`/api/profile/drafts/${draftId}/update`, {
                    method: "POST",
                    body: draft,
                })
                expectStatus(updateResponse, 200, `draft title update ${JSON.stringify(draft.title)} (${marker})`)
                expect(updateResponse._data?.title).toBe(draft.title)
            }

            const invalidTitleResponse = await admin.fetchRaw("/api/profile/drafts/add", {
                method: "POST",
                body: {
                    type: "post",
                    title: "x".repeat(129),
                    content: `Too long ${marker}`,
                    topics: [],
                    images: [],
                },
            })
            expectStatus(invalidTitleResponse, 400, "draft title over 128 characters")

            const invalidTypeResponse = await admin.fetchRaw("/api/profile/drafts/add", {
                method: "POST",
                body: {
                    type: "unknown",
                    title: `Invalid type ${marker}`,
                    content: "",
                    topics: [],
                    images: [],
                },
            })
            expectStatus(invalidTypeResponse, 400, "invalid draft type")
        }
        finally {
            await admin.query(drafts.map(draft => `DELETE ${draft.id};`).join("\n"))
        }
    })
})
