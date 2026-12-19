import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import type { AppSettings, Comment, Recording, Media, Page, Gallery, Post, Thread, User } from "../../shared/types"
import type { RecordingPreview } from "../../shared/types/previews"
import { extractId } from "../../shared/utils/records"
import { expectStatus, fetch, grabExampleServer, grabUser, uniqueTestIp } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const otherUser = exampleServer.users.postAuthor
const actionUser = exampleServer.users.awardSender

function createMp3Frame() {
    const frame = Buffer.alloc(417)
    frame.writeUInt32BE(0xfffb9000, 0)
    return frame
}

function createMp3File() {
    return Buffer.concat(Array.from({ length: 40 }, () => createMp3Frame()))
}

function createAudioUploadForm(data = createMp3File(), fileName = "fixture.mp3") {
    const form = new FormData()
    form.append("file", new Blob([data], { type: "audio/mpeg" }), fileName)
    return form
}

async function clearTokenBalances(): Promise<() => Promise<void>> {
    const [users] = await admin.query<{ id: string, tokens: number }[][]>(`
        SELECT id, tokens
        FROM user
        WHERE id != user:deleted AND tokens > 0;
    `)
    await admin.query("UPDATE user SET tokens = 0 WHERE id != user:deleted;")

    return async () => {
        for (const user of users ?? []) {
            await admin.query(`UPDATE ${user.id} SET tokens = ${user.tokens};`)
        }
    }
}

it("enforces gallery and attachment policies independently and preserves existing media", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )
    const threadEnabledSettings: AppSettings = {
        ...originalSettings,
        threads: { ...originalSettings.threads, enabled: true },
    }
    const marker = uniqueTestId(12)
    const imageId = `mediaPolicy${marker}`
    const imageRecord = `media:${imageId}`
    const postIds: string[] = []
    const threadIds: string[] = []
    let galleryId: string | undefined

    try {
        await admin.query(`CREATE ONLY ${imageRecord} SET user = ${admin.user.id}, category = "image", type = "jpeg", origin = "https://example.invalid", tokens = 0, status = "active", description = "", visits = 1;`)

        const galleryDisabled: AppSettings = {
            ...threadEnabledSettings,
            media: {
                ...originalSettings.media,
                images: {
                    ...originalSettings.media.images,
                    enabled: true,
                    attachments: { ...originalSettings.media.images.attachments, posts: true, threads: false },
                },
                gallery: { enabled: false },
            },
            feeds: {
                ...originalSettings.feeds,
                images: true,
            },
        }
        expectStatus(await updateSettings(galleryDisabled), 200, "disable gallery publishing and thread attachments")
        expect((await admin.fetch<AppSettings>("/api/settings/default")).feeds.images).toBe(true)

        expectStatus(await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: { images: [imageRecord], title: "Disabled gallery", description: "", topics: [] },
        }), 403)

        const postResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: {
                title: `Image policy post ${marker}`,
                content: "This post is allowed to attach an image.",
                topics: [],
                images: [imageRecord],
            },
        })
        expectStatus(postResponse, 200, "allow post attachments while gallery publishing is disabled")
        const parentPostRecordId = postResponse._data!
        const parentPostId = extractId(parentPostRecordId)
        expect(parentPostId).toBeDefined()
        postIds.push(parentPostId!)

        expectStatus(await admin.fetchRaw("/api/thread/add", {
            method: "POST",
            body: {
                content: "This thread attachment is disabled.",
                topics: [],
                images: [imageRecord],
            },
        }), 403, "disable thread attachments independently")

        const postAttachmentsDisabled: AppSettings = {
            ...threadEnabledSettings,
            media: {
                ...originalSettings.media,
                images: {
                    ...originalSettings.media.images,
                    enabled: true,
                    attachments: { ...originalSettings.media.images.attachments, posts: false, threads: true },
                },
                gallery: { enabled: true },
            },
        }
        expectStatus(await updateSettings(postAttachmentsDisabled), 200, "enable gallery and thread attachments only")

        const publishResponse = await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: { images: [imageRecord], title: "Enabled gallery", description: "", topics: [] },
        })
        expectStatus(publishResponse, 200, "allow gallery publishing while post attachments are disabled")
        const galleries = await admin.fetch<Page<Gallery>>("/api/gallery")
        const gallery = galleries.items.find(item => item.images.some(image => image.id === imageRecord))
        expect(gallery).toBeDefined()
        galleryId = extractId(gallery!.id)

        expectStatus(await admin.fetchRaw("/api/post/add", {
            method: "POST",
            body: {
                title: `Disabled image post ${marker}`,
                content: "This post must not attach an image.",
                topics: [],
                images: [imageRecord],
            },
        }), 403, "disable post attachments")

        expectStatus(await admin.fetchRaw("/api/post/add", {
            method: "POST",
            body: {
                title: `Disabled image reply ${marker}`,
                content: "Replies follow the post attachment setting.",
                replyTo: parentPostRecordId,
                topics: [],
                images: [imageRecord],
            },
        }), 403, "disable image attachments to replies")

        const threadResponse = await admin.fetchRaw<Thread["id"]>("/api/thread/add", {
            method: "POST",
            body: {
                content: "This thread attachment remains allowed.",
                topics: [],
                images: [imageRecord],
            },
        })
        expectStatus(threadResponse, 200, "allow thread attachments while post attachments are disabled")
        const threadId = extractId(threadResponse._data!)
        expect(threadId).toBeDefined()
        threadIds.push(threadId!)

        const postWithoutImages = await admin.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: {
                title: `Text-only policy post ${marker}`,
                content: "Posts without images remain allowed.",
                topics: [],
                images: [],
            },
        })
        expectStatus(postWithoutImages, 200, "allow posts without image attachments")
        const textPostId = extractId(postWithoutImages._data!)
        expect(textPostId).toBeDefined()
        postIds.push(textPostId!)

        const uploadsDisabled: AppSettings = {
            ...threadEnabledSettings,
            media: {
                ...originalSettings.media,
                images: {
                    ...originalSettings.media.images,
                    enabled: false,
                    attachments: { ...originalSettings.media.images.attachments, posts: true, threads: true },
                },
                gallery: { enabled: true },
            },
        }
        expectStatus(await updateSettings(uploadsDisabled), 200, "disable image uploads while leaving gallery publishing enabled")
        expectStatus(await admin.fetchRaw("/api/gallery/publish", {
            method: "POST",
            body: { images: [imageRecord], title: "Uploads disabled", description: "", topics: [] },
        }), 403, "block gallery publishing when image uploads are disabled")
        expectStatus(await admin.fetchRaw("/api/post/add", {
            method: "POST",
            body: {
                title: `Disabled global image post ${marker}`,
                content: "The global image setting also blocks attachments.",
                topics: [],
                images: [imageRecord],
            },
        }), 403, "block post attachments when image uploads are disabled")
        expectStatus(await admin.fetchRaw("/api/thread/add", {
            method: "POST",
            body: {
                content: "The global image setting also blocks thread attachments.",
                topics: [],
                images: [imageRecord],
            },
        }), 403, "block thread attachments when image uploads are disabled")

        const savedGallery = await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)
        expect(savedGallery.images.map(image => image.id)).toContain(imageRecord)
        const savedPost = await admin.fetch<Post>(`/api/post/${parentPostId}`)
        expect(savedPost.images.map(image => image.id)).toContain(imageRecord)
        const savedThread = await admin.fetch<Thread>(`/api/thread/${threadId}`)
        expect(savedThread.images.map(image => image.id)).toContain(imageRecord)
    }
    finally {
        try {
            expectStatus(await updateSettings(originalSettings), 200, "restore application settings")
        }
        finally {
            await admin.query([
                ...(galleryId ? [`DELETE gallery:${galleryId};`] : []),
                ...postIds.map(id => `DELETE post:${id};`),
                ...threadIds.map(id => `DELETE thread:${id};`),
                `DELETE media:${imageId};`,
                `DELETE mediaTrash:${imageId};`,
            ].join("\n"))
        }
    }
})

it("enforces the configured thread image limit without changing existing attachments", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateSettings = (threadLimit: number) => admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        {
            method: "POST",
            body: {
                ...originalSettings,
                threads: { ...originalSettings.threads, enabled: true },
                media: {
                    ...originalSettings.media,
                    images: {
                        ...originalSettings.media.images,
                        enabled: true,
                        attachments: { ...originalSettings.media.images.attachments, threads: true, threadLimit },
                    },
                },
            },
        },
    )
    const marker = uniqueTestId(12)
    const imageIds = Array.from({ length: 4 }, (_, index) => `media:threadLimit${marker}_${index}`)
    let threadId: string | undefined
    let boundaryThreadId: string | undefined

    try {
        await admin.query(imageIds.map(id =>
            `CREATE ONLY ${id} SET user = ${admin.user.id}, category = "image", type = "png", origin = "https://example.invalid", tokens = 0, status = "active";`,
        ).join("\n"))
        expectStatus(await updateSettings(4), 200, "set thread image limit")
        const created = await admin.fetchRaw<Thread["id"]>("/api/thread/add", {
            method: "POST",
            body: { content: `Thread limit ${marker}`, topics: [], images: imageIds },
        })
        expectStatus(created, 200, "accept images at the limit")
        threadId = extractId(created._data!)

        expectStatus(await updateSettings(3), 200, "lower thread image limit")
        const boundary = await admin.fetchRaw<Thread["id"]>("/api/thread/add", {
            method: "POST",
            body: { content: `Boundary thread limit ${marker}`, topics: [], images: imageIds.slice(0, 3) },
        })
        expectStatus(boundary, 200, "accept the lowered limit")
        boundaryThreadId = extractId(boundary._data!)
        expectStatus(await admin.fetchRaw("/api/thread/add", {
            method: "POST",
            body: { content: `Rejected thread limit ${marker}`, topics: [], images: imageIds },
        }), 400, "reject images above the limit")
        const existing = await admin.fetch<Thread>(`/api/thread/${threadId}`)
        expect(existing.images.map(image => image.id)).toEqual(imageIds)
        const rejected = await admin.query<Array<Array<{ id: string }>>>(`SELECT id FROM thread WHERE content = "Rejected thread limit ${marker}";`)
        expect(rejected[0]).toEqual([])
    }
    finally {
        try {
            expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
                method: "POST",
                body: originalSettings,
            }), 200, "restore application settings")
        }
        finally {
            await admin.query([
                ...(threadId ? [`DELETE thread:${threadId};`] : []),
                ...(boundaryThreadId ? [`DELETE thread:${boundaryThreadId};`] : []),
                ...imageIds.map(id => `DELETE ${id};`),
            ].join("\n"))
        }
    }
})

describe("audio and recording lifecycle", () => {
    it("rejects disabled, invalid, and unaffordable audio uploads without creating media", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const originalTokens = (await admin.fetch<User>("/api/profile/authenticate")).tokens
        const uploadSettings = (enabled: boolean) => admin.fetchRaw(settingsPath, {
            method: "POST",
            body: {
                ...originalSettings,
                tokens: { enabled: true },
                media: {
                    ...originalSettings.media,
                    tokens: { ...originalSettings.media.tokens, enabled: true },
                    audio: { ...originalSettings.media.audio, enabled },
                },
            },
        })
        const audioMedia = () => admin.query<Array<Array<string>>>(
            `SELECT VALUE id FROM media WHERE user = ${admin.user.id} AND category = "audio";`,
        )
        const mediaBefore = (await audioMedia())[0] ?? []

        try {
            expect(originalTokens).toBeGreaterThan(0)
            expectStatus(await uploadSettings(false), 200, "disable audio uploads")
            expectStatus(await admin.fetchRaw("/api/audio/upload", {
                method: "POST",
                body: createAudioUploadForm(),
            }), 503, "reject disabled audio upload")
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(originalTokens)

            expectStatus(await uploadSettings(true), 200, "enable audio uploads")
            expectStatus(await admin.fetchRaw("/api/audio/upload", {
                method: "POST",
                body: createAudioUploadForm(Buffer.from("not an MPEG audio stream"), "invalid.mp3"),
            }), 400, "reject invalid audio")
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(originalTokens)

            await admin.query(`UPDATE ${admin.user.id} SET tokens = 0;`)
            expectStatus(await admin.fetchRaw("/api/audio/upload", {
                method: "POST",
                body: createAudioUploadForm(),
            }), 409, "reject upload without tokens")

            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(0)
            expect((await audioMedia())[0] ?? []).toEqual(mediaBefore)
        }
        finally {
            const restoreTokenBalances = await clearTokenBalances()
            try {
                expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore audio settings")
            }
            finally {
                await restoreTokenBalances()
                await admin.query(`UPDATE ${admin.user.id} SET tokens = ${originalTokens};`)
            }
        }
    })

    it("keeps enabled image and audio uploads free when token use is disabled", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const tokensBefore = (await admin.fetch<User>("/api/profile/authenticate")).tokens
        const mediaRecords: string[] = []

        try {
            const freeUploadSettings: AppSettings = {
                ...originalSettings,
                media: {
                    ...originalSettings.media,
                    tokens: { enabled: true },
                    audio: { ...originalSettings.media.audio, enabled: true },
                },
            }
            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: freeUploadSettings }), 200)
            await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")

            const upload = await admin.fetchRaw<{ media: Media, tokens: number }>("/api/audio/upload", {
                method: "POST",
                body: createAudioUploadForm(),
                headers: { "X-Forwarded-For": uniqueTestIp() },
            })
            expectStatus(upload, 200, "audio remains available without token use")
            expect(upload._data!.tokens).toBe(0)
            expect(upload._data!.media.tokens).toBe(0)
            const audioId = extractId(upload._data!.media.id)
            if (!audioId) throw new Error("Audio upload response has no media ID.")
            mediaRecords.push(`media:${audioId}`)

            const imageForm = new FormData()
            imageForm.append("file", new Blob([
                await readFile(join(process.cwd(), "public", "images", "surrealdb-icon.png")),
            ], { type: "image/png" }), "token-disabled.png")
            const imageUpload = await admin.fetchRaw<{ media: Media, tokens: number }>("/api/image/upload", {
                method: "POST",
                body: imageForm,
                headers: { "X-Forwarded-For": uniqueTestIp() },
            })
            expectStatus(imageUpload, 200, "image remains available without token use")
            expect(imageUpload._data!.tokens).toBe(0)
            expect(imageUpload._data!.media.tokens).toBe(0)
            const imageId = extractId(imageUpload._data!.media.id)
            if (!imageId) throw new Error("Image upload response has no media ID.")
            mediaRecords.push(`media:${imageId}`)

            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(tokensBefore)
        }
        finally {
            if (mediaRecords.length) await admin.query(mediaRecords.map(id => `DELETE ${id};`).join("\n"))
            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore audio settings")
        }
    })

    it("keeps uploaded audio private until it is published", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const topicId = `topic:audioPublish${uniqueTestId(12)}`
        const audioSettings: AppSettings = {
            ...originalSettings,
            tokens: { enabled: true },
            media: {
                ...originalSettings.media,
                tokens: { ...originalSettings.media.tokens, enabled: true },
                audio: { ...originalSettings.media.audio, enabled: true },
            },
            feeds: { ...originalSettings.feeds, audio: true },
        }
        const tokensBefore = (await admin.fetch<User>("/api/profile/authenticate")).tokens
        let mediaId: string | undefined
        let audioRecord: string | undefined

        try {
            await admin.query(`CREATE ONLY ${topicId} SET posts = [], threads = [];`)
            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: audioSettings }), 200)

            const uploadResponse = await admin.fetchRaw<{ media: Media, tokens: number }>("/api/audio/upload", {
                method: "POST",
                body: createAudioUploadForm(),
            })
            expectStatus(uploadResponse, 200, "audio upload stage")
            const uploadedMedia = uploadResponse._data!.media
            mediaId = extractId(uploadedMedia.id)
            if (!mediaId) throw new Error("Audio upload response has no media ID.")
            expect(uploadedMedia.id).toMatch(/^media:/)
            expect(uploadedMedia.category).toBe("audio")
            expect(uploadedMedia.type).toBe("mp3")
            expect(uploadResponse._data!.tokens).toBeGreaterThan(0)
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(tokensBefore - uploadResponse._data!.tokens)

            for (const path of [
                "/api/recording?sortBy=new&pageSize=50",
                "/api/feed/popular?sortBy=new&pageSize=50",
                `/api/topic/${extractId(topicId)}/feed?sortBy=new&pageSize=50`,
            ]) {
                const publicResponse = await fetch(path)
                expectStatus(publicResponse, 200, `staged audio is not exposed by ${path}`)
                expect(await publicResponse.clone().text()).not.toContain(mediaId)
            }
            expectStatus(await fetch(`/api/recording/${mediaId}`), 404, "staged audio has no public detail page")
            expectStatus(await fetch(`/cdn/audio/${mediaId}.mp3`), 401, "unpublished audio is private")
            expectStatus(await fetch(`/cdn/audio/${mediaId}.mp3`, { headers: { Range: "bytes=0-0" } }), 401, "range requests do not bypass staged audio privacy")
            expectStatus(await admin.fetchRaw(`/cdn/audio/${mediaId}.mp3`), 200, "owner can preview staged audio")
            const stagedRangeResponse = await fetch(`/cdn/audio/${mediaId}.mp3`, {
                headers: { Authorization: admin.accessToken, Range: "bytes=0-15" },
            })
            expectStatus(stagedRangeResponse, 206, "owner can preview a range of staged audio")
            expect(stagedRangeResponse.headers.get("content-range")).toBe(`bytes 0-15/${createMp3File().length}`)
            await stagedRangeResponse.arrayBuffer()

            const invalidTitle = await admin.fetchRaw("/api/recording/publish", {
                method: "POST",
                body: { media: uploadedMedia.id, title: " Bad ", description: "", topics: [topicId] },
            })
            expectStatus(invalidTitle, 400, "reject a padded title that is too short after trimming")
            expect(invalidTitle._data).toMatchObject({
                message: "title: must be at least 4 characters after trimming",
            })
            const unpublishedRecordings = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM recording WHERE media = ${uploadedMedia.id};`)
            expect(unpublishedRecordings[0]).toEqual([])

            const publishResponse = await admin.fetchRaw<Recording["id"]>("/api/recording/publish", {
                method: "POST",
                body: {
                    media: uploadedMedia.id,
                    title: " Published test audio ",
                    description: "Audio publication description.",
                    topics: [topicId],
                },
            })
            expectStatus(publishResponse, 200, "publish audio stage")
            audioRecord = publishResponse._data!

            const publishedRecording = await admin.fetch<Recording>(`/api/recording/${extractId(audioRecord)}`)
            expect(publishedRecording).toMatchObject({
                id: audioRecord,
                title: "Published test audio",
                media: { id: uploadedMedia.id, category: "audio", type: "mp3" },
            })
            expect((await admin.fetch<{ status: string }>(`/api/topic/${extractId(topicId)}`)).status).toBe("active")
            const recordingFeed = await admin.fetch<Page<RecordingPreview>>("/api/recording?sortBy=new&pageSize=1")
            expect(recordingFeed.items[0]?.id).toBe(audioRecord)
            expect(recordingFeed.pageSize).toBe(1)
            expect(recordingFeed.offset).toBe(0)
            const audioPath = `/cdn/audio/${mediaId}.mp3`
            const audioSize = createMp3File().length
            const fullAudioResponse = await fetch(audioPath)
            expectStatus(fullAudioResponse, 200, "published audio is publicly playable")
            expect(fullAudioResponse.headers.get("accept-ranges")).toBe("bytes")
            expect(fullAudioResponse.headers.get("content-length")).toBe(String(audioSize))
            expect(new Uint8Array(await fullAudioResponse.arrayBuffer())).toEqual(new Uint8Array(createMp3File()))

            const rangeResponse = await fetch(audioPath, { headers: { Range: "bytes=0-15" } })
            expectStatus(rangeResponse, 206, "published audio supports byte-range playback")
            expect(rangeResponse.headers.get("content-range")).toBe(`bytes 0-15/${audioSize}`)
            expect(rangeResponse.headers.get("content-length")).toBe("16")
            expect(new Uint8Array(await rangeResponse.arrayBuffer())).toEqual(new Uint8Array(createMp3File().subarray(0, 16)))

            const openEndedRangeResponse = await fetch(audioPath, { headers: { Range: "bytes=16-" } })
            expectStatus(openEndedRangeResponse, 206, "published audio supports open-ended ranges")
            expect(openEndedRangeResponse.headers.get("content-range")).toBe(`bytes 16-${audioSize - 1}/${audioSize}`)
            expect(new Uint8Array(await openEndedRangeResponse.arrayBuffer())).toEqual(new Uint8Array(createMp3File().subarray(16)))

            const suffixResponse = await fetch(audioPath, { headers: { Range: "bytes=-8" } })
            expectStatus(suffixResponse, 206, "published audio supports suffix ranges")
            expect(suffixResponse.headers.get("content-range")).toBe(`bytes ${audioSize - 8}-${audioSize - 1}/${audioSize}`)
            expect(new Uint8Array(await suffixResponse.arrayBuffer())).toEqual(new Uint8Array(createMp3File().subarray(-8)))

            const unsatisfiableRangeResponse = await fetch(audioPath, { headers: { Range: `bytes=${audioSize}-` } })
            expectStatus(unsatisfiableRangeResponse, 416, "reject unsatisfiable byte ranges")
            expect(unsatisfiableRangeResponse.headers.get("content-range")).toBe(`bytes */${audioSize}`)
        }
        finally {
            try {
                if (audioRecord) await admin.query(`DELETE ${audioRecord};`)
            }
            finally {
                try {
                    if (mediaId) expectStatus(await admin.fetchRaw(`/api/media/${mediaId}/delete`), 200, "remove audio test asset")
                }
                finally {
                    try {
                        await admin.query(`DELETE ${topicId};`)
                    }
                    finally {
                        const restoreTokenBalances = await clearTokenBalances()
                        try {
                            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore audio settings")
                        }
                        finally {
                            await restoreTokenBalances()
                            await admin.query(`UPDATE ${admin.user.id} SET tokens = ${tokensBefore};`)
                        }
                    }
                }
            }
        }
    })

    it("refunds an unpublished audio upload when its owner removes it", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const audioSettings: AppSettings = {
            ...originalSettings,
            tokens: { enabled: true },
            media: {
                ...originalSettings.media,
                tokens: { ...originalSettings.media.tokens, enabled: true },
                audio: { ...originalSettings.media.audio, enabled: true },
            },
        }
        const tokensBefore = (await admin.fetch<User>("/api/profile/authenticate")).tokens
        let mediaId: string | undefined

        try {
            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: audioSettings }), 200)

            const uploadResponse = await admin.fetchRaw<{ media: Media, tokens: number }>("/api/audio/upload", {
                method: "POST",
                body: createAudioUploadForm(createMp3File(), "staged.mp3"),
            })
            expectStatus(uploadResponse, 200, "stage audio for removal")
            mediaId = extractId(uploadResponse._data!.media.id)
            if (!mediaId) throw new Error("Audio upload response has no media ID.")
            expect(uploadResponse._data!.tokens).toBeGreaterThan(0)
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(tokensBefore - uploadResponse._data!.tokens)

            expectStatus(await otherUser.fetchRaw(`/api/media/${mediaId}/delete`), 403, "another user cannot remove staged audio")
            const retainedMedia = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM media WHERE id = media:${mediaId};`)
            expect(retainedMedia[0]).toHaveLength(1)

            expectStatus(await admin.fetchRaw(`/api/media/${mediaId}/delete`), 200, "remove unpublished audio")
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(tokensBefore)
            const remainingMedia = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM media WHERE id = media:${mediaId};`)
            expect(remainingMedia[0]).toEqual([])
        }
        finally {
            try {
                if (mediaId) {
                    const remainingMedia = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM media WHERE id = media:${mediaId};`)
                    if (remainingMedia[0]?.length) await admin.fetchRaw(`/api/media/${mediaId}/delete`)
                }
            }
            finally {
                const restoreTokenBalances = await clearTokenBalances()
                try {
                    expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore audio settings")
                }
                finally {
                    await restoreTokenBalances()
                    await admin.query(`UPDATE ${admin.user.id} SET tokens = ${tokensBefore};`)
                }
            }
        }
    })

    it("supports recording actions and atomically removes a recording and its audio asset", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const restoreTokenBalances = await clearTokenBalances()
        const suffix = uniqueTestId(12)
        const topicId = `topic:recordingActions${suffix}`
        const mediaId = `media:recordingActions${suffix}`
        const recordingId = `recording:recordingActions${suffix}`

        try {
            expectStatus(await admin.fetchRaw(settingsPath, {
                method: "POST",
                body: { ...originalSettings, tokens: { enabled: true } },
            }), 200, "enable token use for recording awards")
            await admin.query(`
                UPDATE ${admin.user.id} SET tokens = 1000;
                UPDATE ${otherUser.user.id} SET tokens = 1000;
            `)
            const ownerBefore = await otherUser.fetch<User>("/api/profile/authenticate")
            const adminBefore = await admin.fetch<User>("/api/profile/authenticate")

            await admin.query(`
                CREATE ONLY ${topicId} SET posts = [], threads = [];
                CREATE ONLY ${mediaId} SET
                    user = ${ownerBefore.id},
                    category = "audio",
                    type = "mp3",
                    origin = "https://example.invalid",
                    tokens = 25000,
                    status = "active",
                    description = "",
                    visits = 1;
                CREATE ONLY ${recordingId} SET
                    user = ${ownerBefore.id},
                    media = ${mediaId},
                    title = "Recording action test",
                    description = "Original description.",
                    topics = [${topicId}];
            `)

            const missingAudioId = extractId(mediaId)
            if (!missingAudioId) throw new Error("Recording test media has no ID.")
            expectStatus(await fetch(`/cdn/audio/${missingAudioId}.mp3`), 404, "missing audio files return not found")

            expectStatus(await admin.fetchRaw(`/api/recording/${extractId(recordingId)}/edit`, {
                method: "POST",
                body: { title: "Not the owner", description: "" },
            }), 403, "only the recording owner can edit")
            const invalidTitle = await otherUser.fetchRaw(`/api/recording/${extractId(recordingId)}/edit`, {
                method: "POST",
                body: { title: " Bad ", description: "" },
            })
            expectStatus(invalidTitle, 400, "recording edit validates the title after trimming")
            expect(JSON.stringify(invalidTitle._data)).toContain("title: must be at least 4 characters after trimming")
            expectStatus(await otherUser.fetchRaw(`/api/recording/${extractId(recordingId)}/edit`, {
                method: "POST",
                body: { title: " Updated recording title ", description: "Updated description." },
            }), 200, "recording owner can edit")

            expectStatus(await admin.fetchRaw(`/api/moderation/recording/${extractId(recordingId)}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            }), 200, "moderator can lock a recording")
            expectStatus(await otherUser.fetchRaw(`/api/recording/${extractId(recordingId)}/edit`, {
                method: "POST",
                body: { title: "Updated recording title", description: "Locked edit." },
            }), 409, "locked recordings cannot be edited")
            expectStatus(await admin.fetchRaw(`/api/moderation/recording/${extractId(recordingId)}/lock/clear`, {
                method: "POST",
            }), 200, "moderator can unlock a recording")

            expectStatus(await admin.fetchRaw(`/api/recording/${extractId(recordingId)}/tag/add`, {
                method: "POST",
                body: { tag: "spoiler" },
            }), 204, "moderator can tag a recording")
            const taggedRecording = await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)
            expect(taggedRecording).toMatchObject({
                title: "Updated recording title",
                description: "Updated description.",
                tags: ["spoiler"],
                edited: true,
            })

            expectStatus(await actionUser.fetchRaw(`/api/vote/${recordingId}/positive`, { method: "POST" }), 200, "recordings support positive votes")
            expect((await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)).votes.positive).toContain(actionUser.user.id)

            expectStatus(await actionUser.fetchRaw(`/api/vote/${recordingId}/save`, { method: "POST" }), 200, "recording can be saved")
            let savedRecording = await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)
            expect(savedRecording.votes.saves).toContain(actionUser.user.id)
            expectStatus(await actionUser.fetchRaw(`/api/vote/${recordingId}/unsave`, { method: "POST" }), 200, "recording can be unsaved")
            savedRecording = await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)
            expect(savedRecording.votes.saves).not.toContain(actionUser.user.id)

            expectStatus(await admin.fetchRaw(`/api/recording/${extractId(recordingId)}/archive`, { method: "POST" }), 200, "admin can archive a recording")
            expect((await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)).status).toBe("archived")
            expectStatus(await admin.fetchRaw(`/api/recording/${extractId(recordingId)}/archive`, { method: "POST" }), 200, "admin can unarchive a recording")
            expect((await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)).status).toBe("active")

            expectStatus(await admin.fetchRaw(`/api/award/recording/${extractId(recordingId)}`, { method: "POST" }), 200, "a recording can be awarded")
            expectStatus(await admin.fetchRaw(`/api/award/recording/${extractId(recordingId)}`, { method: "POST" }), 409, "a recording cannot be awarded twice by the same user")
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(adminBefore.tokens - 64)
            expect((await otherUser.fetch<User>("/api/profile/authenticate")).tokens).toBe(ownerBefore.tokens + 64)

            expectStatus(await actionUser.fetchRaw(`/api/recording/${extractId(recordingId)}/delete`, { method: "POST" }), 403, "non-owners cannot delete recordings")
            const deletionResponse = await admin.fetchRaw<{ refundedTokens: number, preserved: boolean }>(`/api/recording/${extractId(recordingId)}/delete`, { method: "POST" })
            expectStatus(deletionResponse, 200, "admin can delete a recording")
            expect(deletionResponse._data).toEqual({ refundedTokens: 25000, preserved: false })
            expect((await otherUser.fetch<User>("/api/profile/authenticate")).tokens).toBe(ownerBefore.tokens + 64 + 25000)
            expect((await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM recording WHERE id = ${recordingId};`))[0]).toEqual([])
            expect((await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM media WHERE id = ${mediaId};`))[0]).toEqual([])
            expect((await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM topic WHERE id = ${topicId};`))[0]).toEqual([])
        }
        finally {
            try {
                await admin.query(`
                    DELETE notification WHERE context = ${recordingId};
                    DELETE report WHERE subject = ${recordingId};
                    DELETE moderation WHERE subject = ${recordingId};
                    DELETE ${recordingId};
                    DELETE mediaTrash:${extractId(mediaId)};
                    DELETE ${mediaId};
                    DELETE ${topicId};
                    UPDATE ${admin.user.id} SET tokens = 0;
                    UPDATE ${otherUser.user.id} SET tokens = 0;
                `)
            }
            finally {
                try {
                    expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore audio settings")
                }
                finally {
                    await restoreTokenBalances()
                }
            }
        }
    })

    it("preserves recording discussions when deleting the audio and refunding its owner", async () => {
        const ownerBefore = await otherUser.fetch<User>("/api/profile/authenticate")
        const suffix = uniqueTestId(12)
        const topicId = `topic:recordingComments${suffix}`
        const mediaId = `media:recordingComments${suffix}`
        const recordingId = `recording:recordingComments${suffix}`
        let rootCommentId: Comment["id"] | undefined
        let replyCommentId: Comment["id"] | undefined

        try {
            await admin.query(`
                CREATE ONLY ${topicId};
                CREATE ONLY ${mediaId} SET
                    user = ${ownerBefore.id},
                    category = "audio",
                    type = "mp3",
                    origin = "https://example.invalid",
                    tokens = 25000,
                    status = "active",
                    description = "",
                    visits = 1;
                CREATE ONLY ${recordingId} SET
                    user = ${ownerBefore.id},
                    media = ${mediaId},
                    title = "Recording discussion test",
                    description = "Keep the discussion.",
                    topics = [${topicId}];
            `)

            const root = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: recordingId, replyTo: recordingId, content: "A root comment." },
            })
            expectStatus(root, 200, "users can comment on recordings")
            rootCommentId = root._data

            const reply = await otherUser.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: recordingId, replyTo: rootCommentId, content: "A reply." },
            })
            expectStatus(reply, 200, "users can reply to recording comments")
            replyCommentId = reply._data

            const published = await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}?sortBy=new`)
            expect(published.comments).toEqual(expect.arrayContaining([
                expect.objectContaining({ id: rootCommentId, replyTo: recordingId }),
                expect.objectContaining({ id: replyCommentId, replyTo: rootCommentId }),
            ]))

            const deletion = await otherUser.fetchRaw<{ refundedTokens: number, preserved: boolean }>(`/api/recording/${extractId(recordingId)}/delete`, { method: "POST" })
            expectStatus(deletion, 200, "the owner can remove audio while retaining its discussion")
            expect(deletion._data).toEqual({ refundedTokens: 25000, preserved: true })
            expect((await otherUser.fetch<User>("/api/profile/authenticate")).tokens).toBe(ownerBefore.tokens + 25000)

            const retained = await admin.fetch<Recording>(`/api/recording/${extractId(recordingId)}`)
            expect(retained).toMatchObject({
                title: "[deleted]",
                description: "[deleted]",
                status: "deleted",
                topics: [],
            })
            expect(retained.media).toBeUndefined()
            expect(retained.comments).toEqual(expect.arrayContaining([
                expect.objectContaining({ id: rootCommentId, replyTo: recordingId }),
                expect.objectContaining({ id: replyCommentId, replyTo: rootCommentId }),
            ]))
            expect((await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM media WHERE id = ${mediaId};`))[0]).toEqual([])
            expect((await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM mediaTrash WHERE id = mediaTrash:${extractId(mediaId)};`))[0]).toEqual([`mediaTrash:${extractId(mediaId)}`])
            expect((await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM topic WHERE id = ${topicId};`))[0]).toEqual([])
        }
        finally {
            const commentIds = [rootCommentId, replyCommentId].filter((id): id is string => id !== undefined)
            if (commentIds.length > 0) {
                await admin.query(`DELETE notification WHERE context IN [${commentIds.join(",")}];`)
            }
            await admin.query(`
                DELETE notification WHERE context = ${recordingId};
                DELETE report WHERE subject = ${recordingId};
                DELETE moderation WHERE subject = ${recordingId};
                DELETE comment WHERE context = ${recordingId};
                DELETE ${recordingId};
                DELETE mediaTrash:${extractId(mediaId)};
                DELETE ${mediaId};
                DELETE ${topicId};
                UPDATE ${ownerBefore.id} SET tokens = ${ownerBefore.tokens};
            `)
        }
    })
})
