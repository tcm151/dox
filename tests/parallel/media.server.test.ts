import { randomUUID } from "node:crypto"
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import type { AppSettings, Image, Post, Topic, User } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { tokenBalanceLimit } from "../../shared/utils/tokens"
import { emptyTrash } from "../../server/utils/mediaCleanup"
import { validateMediaContent } from "../../server/utils/mediaFormat"
import { expectStatus, fetch, grabExampleServer, grabUser, uniqueTestIp } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const member = exampleServer.users.sampleUser04
const accountPassword = "MediaOwnershipTest-password"

async function createTestAccount() {
    const username = `Media${randomUUID().replaceAll("-", "").slice(0, 12)}`
    const registerResponse = await fetch("/api/user/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
        body: JSON.stringify({ username, email: `${username.toLowerCase()}@example.invalid`, password: accountPassword }),
    })
    expectStatus(registerResponse, 200, "media owner registration stage")
    const accessToken = await registerResponse.text()
    const profileResponse = await fetch("/api/profile/authenticate", { headers: { Authorization: accessToken } })
    expectStatus(profileResponse, 200, "media owner authentication stage")
    return { accessToken, user: await profileResponse.json() as User }
}

async function cleanupTestAccount(user: User) {
    await admin.query(`
        DELETE session WHERE account IN (SELECT VALUE id FROM account WHERE user = ${user.id});
        DELETE account WHERE user = ${user.id};
        DELETE userSettings WHERE user = ${user.id};
        DELETE ${user.id};
    `)
}

function createMp3Frame() {
    const frame = Buffer.alloc(417)
    frame.writeUInt32BE(0xfffb9000, 0)
    return frame
}

describe("profile photos", () => {
    it("reserves photos for their upload target and keeps active photos public and protected", async () => {

        const png = await readFile(join(process.cwd(), "public", "images", "surrealdb-icon.png"))
        const owner = await createTestAccount()
        const id = uniqueTestId()
        const photo = `media:profilePhoto${id}`
        const foreign = `media:topicPhoto${id}`
        const ordinary = `media:ordinaryPhoto${id}`
        const audio = `media:profileAudio${id}`
        const topic = `topic:profilePhoto${id}`
        const topicPath = `/api/topic/${extractId(topic)}`
        let topicPhoto: string | undefined
        const ownerRequest = (path: string, body?: unknown) => fetch(path, {
            method: "PUT",
            headers: { Authorization: owner.accessToken, "Content-Type": "application/json" },
            body: JSON.stringify(body),
        })
        const ownerClearPhoto = (path: string) => fetch(`${path}/clear`, {
            method: "POST",
            headers: { Authorization: owner.accessToken },
        })
        const uploadPhoto = (linked: string) => {
            const body = new FormData()
            body.append("file", new Blob([png], { type: "image/png" }), "profile.png")
            return fetch(`/api/image/upload?linked=${encodeURIComponent(linked)}`, {
                method: "POST",
                headers: { Authorization: owner.accessToken, "X-Forwarded-For": uniqueTestIp() },
                body,
            })
        }

        try {
            await admin.query(`
                CREATE ONLY ${topic};
                CREATE ONLY ${photo} SET user = ${owner.user.id}, category = "image", type = "png",
                    linked = ${owner.user.id}, origin = "https://example.invalid", tokens = 0, status = "active";
                CREATE ONLY ${foreign} SET user = ${admin.user.id}, category = "image", type = "png",
                    linked = ${topic}, origin = "https://example.invalid", tokens = 0, status = "active";
                CREATE ONLY ${ordinary} SET user = ${owner.user.id}, category = "image", type = "png",
                    origin = "https://example.invalid", tokens = 0, status = "active";
                CREATE ONLY ${audio} SET user = ${owner.user.id}, category = "audio", type = "mp3",
                    origin = "https://example.invalid", tokens = 0, status = "active";
                UPDATE userSettings SET privacy.profile = "private" WHERE user = ${owner.user.id};
                UPDATE ${owner.user.id} SET roles = ["moderator"], traits = ["confirmed"];
            `)

            expectStatus(await uploadPhoto(photo), 400)
            expectStatus(await uploadPhoto(admin.user.id), 403)
            expectStatus(await uploadPhoto(topic), 403)
            expectStatus(await ownerRequest("/api/profile/photo", { photo: topic }), 400)
            expectStatus(await ownerRequest("/api/profile/photo", { photo: audio }), 404)
            expectStatus(await ownerRequest("/api/profile/photo", { photo: foreign }), 403)
            const updateProfilePhoto = await ownerRequest("/api/profile/photo", { photo })
            expectStatus(updateProfilePhoto, 200)
            expect(await updateProfilePhoto.json()).toBe(true)
            expectStatus(await ownerRequest("/api/profile/photo", { photo: ordinary }), 403)
            expectStatus(await ownerRequest("/api/profile/photo"), 400)
            expectStatus(await ownerRequest("/api/profile/photo", {}), 400)
            expectStatus(await ownerRequest("/api/profile/photo", { photo: null }), 400)
            const ownProfile = await fetch("/api/profile", { headers: { Authorization: owner.accessToken } })
            expectStatus(ownProfile, 200)
            expect(await ownProfile.json()).toMatchObject({ photo })
            const profile = await fetch(`/api/user/${extractId(owner.user.id)}`)
            expectStatus(profile, 200)
            expect(await profile.json()).toMatchObject({ visible: false, photo })
            expectStatus(await fetch(`/api/image/${extractId(photo)}`), 200)
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(photo)}/delete`), 409)
            expectStatus(await fetch("/api/profile/drafts/add", {
                method: "POST",
                headers: { Authorization: owner.accessToken, "Content-Type": "application/json" },
                body: JSON.stringify({ type: "post", topics: [], images: [photo] }),
            }), 403)

            expectStatus(await ownerRequest(`${topicPath}/photo`, { photo }), 403)
            expect(await admin.fetch<boolean>(`${topicPath}/photo`, { method: "PUT", body: { photo: foreign } })).toBe(true)
            expectStatus(await ownerClearPhoto(`${topicPath}/photo`), 403)
            expect((await admin.fetch<Topic>(topicPath)).photo).toBe(foreign)
            await admin.query(`UPDATE ${topic} SET moderators = [${owner.user.id}];`)
            expectStatus(await ownerRequest(`${topicPath}/photo`, { photo }), 403)
            const upload = await uploadPhoto(topic)
            expectStatus(upload, 200)
            const { media } = await upload.json() as { media: Image }
            topicPhoto = media.id
            expect(media.linked).toBe(topic)
            expectStatus(await ownerRequest(`${topicPath}/photo`, { photo: topicPhoto }), 200)
            expect((await admin.fetch<Topic>(topicPath)).photo).toBe(topicPhoto)
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(foreign)}`), 404)

            const clearProfilePhoto = await ownerClearPhoto("/api/profile/photo")
            expectStatus(clearProfilePhoto, 200)
            expect(await clearProfilePhoto.json()).toBe(true)
            expect((await admin.fetch<Pick<User, "photo">>(`/api/user/${extractId(owner.user.id)}`)).photo ?? undefined).toBeUndefined()
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(topicPhoto)}/delete`), 409)
            const clearTopicPhoto = await ownerClearPhoto(`${topicPath}/photo`)
            expectStatus(clearTopicPhoto, 200)
            expect(await clearTopicPhoto.json()).toBe(true)
            expect((await admin.fetch<Topic>(topicPath)).photo ?? undefined).toBeUndefined()
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(photo)}`), 200)
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(photo)}/delete`), 200)
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(topicPhoto)}/delete`), 200)
        }
        finally {
            await admin.query(`
                DELETE ${topic};
                DELETE ${photo};
                DELETE ${foreign};
                DELETE ${ordinary};
                DELETE ${audio};
                ${topicPhoto ? `DELETE ${topicPhoto};` : ""}
                DELETE mediaTrash:${extractId(photo)};
                DELETE mediaTrash:${extractId(foreign)};
            `)
            await cleanupTestAccount(owner.user)
        }
    }, 30_000)

    it("replaces and refunds the old photo atomically, rejecting refunds over the token limit", async () => {
        const owner = await createTestAccount()
        const id = uniqueTestId()
        const photo = `media:oldProfile${id}`
        const replacement = `media:newProfile${id}`
        const refund = 17
        const headers = { Authorization: owner.accessToken, "Content-Type": "application/json" }
        const setPhoto = (photo: string) => fetch("/api/profile/photo", {
            method: "PUT",
            headers,
            body: JSON.stringify({ photo }),
        })

        try {
            await admin.query(`
                FOR $photo IN [${photo}, ${replacement}] {
                    CREATE ONLY $photo SET user = ${owner.user.id}, category = "image", type = "png",
                        linked = ${owner.user.id}, origin = "https://example.invalid", tokens = ${refund}, status = "active";
                };
            `)

            expectStatus(await setPhoto(photo), 200)
            expectStatus(await setPhoto(photo), 200)

            await admin.query(`UPDATE ${owner.user.id} SET tokens = ${tokenBalanceLimit};`)
            expectStatus(await setPhoto(replacement), 409)
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(photo)}`), 200)
            const unchangedProfile = await fetch("/api/profile/authenticate", { headers })
            expectStatus(unchangedProfile, 200)
            expect(await unchangedProfile.json()).toMatchObject({ photo, tokens: tokenBalanceLimit })

            await admin.query(`UPDATE ${owner.user.id} SET tokens = ${owner.user.tokens};`)
            expectStatus(await setPhoto(replacement), 200)
            expectStatus(await admin.fetchRaw(`/api/image/${extractId(photo)}`), 404)
            const profile = await fetch("/api/profile/authenticate", { headers })
            expectStatus(profile, 200)
            expect(await profile.json()).toMatchObject({ photo: replacement, tokens: owner.user.tokens + refund })
        }
        finally {
            await admin.query(`
                DELETE ${photo};
                DELETE ${replacement};
                DELETE mediaTrash:${extractId(photo)};
            `)
            await cleanupTestAccount(owner.user)
        }
    })
})

describe("media upload validation", () => {
    it("requires authentication and confirmation to upload images", async () => {
        const unauthenticatedResponse = await fetch("/api/image/upload", { method: "POST" })
        expectStatus(unauthenticatedResponse, 401)

        const form = new FormData()
        const unconfirmedResponse = await member.fetchRaw("/api/image/upload", {
            method: "POST",
            body: form,
        })
        expectStatus(unconfirmedResponse, 403)

        const emptyFormResponse = await admin.fetchRaw("/api/image/upload", {
            method: "POST",
            body: form,
        })
        expectStatus(emptyFormResponse, 400)
    })

    it("rejects cross-category, mislabeled, and invalid media before charging tokens", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(settings.media.images.enabled).toBe(true)
        expect(settings.media.audio.enabled).toBe(true)

        const before = await admin.fetch<User>("/api/profile/authenticate")
        const png = await readFile(join(process.cwd(), "public", "images", "surrealdb-icon.png"))
        const mp3 = createMp3Frame()
        expect(await validateMediaContent("image", "image/png", png)).toBe("png")
        expect(await validateMediaContent("audio", "audio/mpeg", mp3)).toBe("mp3")
        await expect(validateMediaContent("audio", "audio/mpeg", Buffer.from("ID3"))).rejects.toThrow()

        const invalidUploads = [
            { type: "audio/mpeg", data: mp3 },
            { type: "image/jpeg", data: png },
            { type: "image/png", data: Buffer.from("not an image") },
        ]
        for (const upload of invalidUploads) {
            const form = new FormData()
            form.append("file", new Blob([upload.data], { type: upload.type }), "invalid-media")
            const response = await fetch("/api/image/upload", {
                method: "POST",
                headers: { Authorization: admin.accessToken, "X-Forwarded-For": uniqueTestIp() },
                body: form,
            })
            expectStatus(response, 400)
        }

        const longDescriptionForm = new FormData()
        longDescriptionForm.append("file", new Blob([png], { type: "image/png" }), "long-description.png")
        longDescriptionForm.append("description", "d".repeat(257))
        const longDescriptionResponse = await fetch("/api/image/upload", {
            method: "POST",
            headers: { Authorization: admin.accessToken, "X-Forwarded-For": uniqueTestIp() },
            body: longDescriptionForm,
        })
        expectStatus(longDescriptionResponse, 400)

        const after = await admin.fetch<User>("/api/profile/authenticate")
        expect(after.tokens).toBe(before.tokens)
    })
})

it("backs off failed cleanup entries so a later valid file is processed", async () => {
    const dataDirectory = process.env.CLASSICFORUM_TEST_DATA_DIRECTORY
    if (!dataDirectory) throw new Error("The isolated test data directory is unavailable.")

    const suffix = uniqueTestId(12)
    const cleanupRoot = await mkdtemp(join(dataDirectory, "media-cleanup-"))
    const failedIds = Array.from(
        { length: 100 },
        (_, index) => `mediaTrash:cleanupFailure${suffix}_${String(index).padStart(3, "0")}`,
    )
    const audioFailedId = `mediaTrash:cleanupAudioFailure${suffix}`
    const firstFailedId = failedIds[0]
    if (!firstFailedId) throw new Error("The cleanup failure fixture is empty.")
    const firstFailedMediaId = extractId(firstFailedId)
    if (!firstFailedMediaId) throw new Error(`Invalid test media ID: ${firstFailedId}`)
    const validId = `mediaTrash:cleanupValid${suffix}`
    const missingId = `mediaTrash:cleanupMissing${suffix}`
    const allFailedIds = [...failedIds, audioFailedId]
    const allIds = [...allFailedIds, validId, missingId]
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    class TestDatabaseQuery {
        private sql = ""
        private parameters: Record<string, unknown> = {}

        addSql(sql: string) {
            this.sql = sql
            return this
        }

        addRecord(key: string, value: string) {
            this.parameters[key] = value
            return this
        }

        addParameter(key: string, value: unknown) {
            this.parameters[key] = value
            return this
        }

        async queryAll<T>() {
            const results = await admin.query<Array<Array<T>>>(this.sql)
            return results[0] ?? []
        }

        async execute() {
            for (const [key, value] of Object.entries(this.parameters)) {
                const replacement = key === "media" ? String(value) : JSON.stringify(value)
                this.sql = this.sql.replace(`$${key}`, replacement)
            }
            await admin.query(this.sql)
        }
    }

    try {
        vi.stubGlobal("DatabaseQuery", TestDatabaseQuery)
        vi.stubGlobal("useRuntimeConfig", () => ({ data: { path: cleanupRoot } }))
        await admin.query([
            ...failedIds.map(id => `CREATE ONLY ${id} SET type = "image", extension = "mp3", time = time::now() - 2h;`),
            `CREATE ONLY ${audioFailedId} SET type = "audio", extension = "mp3", time = time::now() - 2h;`,
            `CREATE ONLY ${validId} SET type = "image", extension = "png", time = time::now() - 1h;`,
            `CREATE ONLY ${missingId} SET type = "image", extension = "png", time = time::now();`,
        ].join("\n"))

        await mkdir(join(cleanupRoot, "image"), { recursive: true })
        for (const id of failedIds) {
            const mediaId = extractId(id)
            if (!mediaId) throw new Error(`Invalid test media ID: ${id}`)
            const filePath = join(cleanupRoot, "image", `${mediaId}.mp3`)
            await mkdir(filePath)
            await writeFile(join(filePath, "retain"), "not a removable file")
        }
        const failedAudioMediaId = extractId(audioFailedId)
        if (!failedAudioMediaId) throw new Error(`Invalid test media ID: ${audioFailedId}`)
        const failedAudioFilePath = join(cleanupRoot, "audio", `${failedAudioMediaId}.mp3`)
        await mkdir(failedAudioFilePath, { recursive: true })
        await writeFile(join(failedAudioFilePath, "retain"), "not a removable file")

        const validMediaId = extractId(validId)
        if (!validMediaId) throw new Error(`Invalid test media ID: ${validId}`)
        const validFilePath = join(cleanupRoot, "image", `${validMediaId}.png`)
        await writeFile(validFilePath, "valid cleanup target")

        await emptyTrash()
        await emptyTrash()

        await expect(access(validFilePath)).rejects.toMatchObject({ code: "ENOENT" })
        await expect(access(join(cleanupRoot, "image", `${firstFailedMediaId}.mp3`, "retain"))).resolves.toBeUndefined()
        await expect(access(join(failedAudioFilePath, "retain"))).resolves.toBeUndefined()
        const remainingFailures = await admin.query<Array<Array<{ attempts: number, lastError: string, retryAfter: string }>>>(
            `SELECT attempts, lastError, retryAfter FROM mediaTrash WHERE id IN [${allFailedIds.join(", ")}];`,
        )
        expect(remainingFailures[0]).toHaveLength(101)
        expect(remainingFailures[0]?.every(item =>
            item.attempts === 1 && item.lastError.length > 0 && Date.parse(item.retryAfter) > Date.now(),
        )).toBe(true)

        const removedRecords = await admin.query<Array<Array<{ id: string }>>>(
            `SELECT id FROM mediaTrash WHERE id IN [${validId}, ${missingId}];`,
        )
        expect(removedRecords[0]).toEqual([])

        const retryFilePath = join(cleanupRoot, "image", `${firstFailedMediaId}.mp3`)
        await rm(retryFilePath, { recursive: true, force: true })
        await writeFile(retryFilePath, "recovered file")
        await admin.query(`UPDATE ONLY ${firstFailedId} SET retryAfter = time::now() - 1s;`)
        await emptyTrash()

        const retriedRecord = await admin.query<Array<Array<{ id: string }>>>(
            `SELECT id FROM mediaTrash WHERE id = ${firstFailedId};`,
        )
        expect(retriedRecord[0]).toEqual([])
        await expect(access(retryFilePath)).rejects.toMatchObject({ code: "ENOENT" })

        await rm(failedAudioFilePath, { recursive: true, force: true })
        await writeFile(failedAudioFilePath, "recovered audio file")
        await admin.query(`UPDATE ONLY ${audioFailedId} SET retryAfter = time::now() - 1s;`)
        await emptyTrash()
        const retriedAudioRecord = await admin.query<Array<Array<{ id: string }>>>(
            `SELECT id FROM mediaTrash WHERE id = ${audioFailedId};`,
        )
        expect(retriedAudioRecord[0]).toEqual([])
        await expect(access(failedAudioFilePath)).rejects.toMatchObject({ code: "ENOENT" })
    }
    finally {
        vi.unstubAllGlobals()
        errorSpy.mockRestore()
        await admin.query(allIds.map(id => `DELETE ${id};`).join("\n"))
        await rm(cleanupRoot, { recursive: true, force: true })
    }
}, 15_000)

describe("image attachment lifecycle", () => {
    it("uploads an image for free when media token charging is disabled", async () => {
        const before = await admin.fetch("/api/profile/authenticate")
        const bytes = await readFile(join(process.cwd(), "public", "images", "surrealdb-icon.png"))
        const form = new FormData()
        form.append("file", new Blob([bytes], { type: "image/png" }), "surrealdb-icon.png")
        form.append("description", "A per-file description for the uploaded test image.")
        let imageId: string | undefined
        let imageDeleted = false

        try {
            const uploadResponse = await admin.fetchRaw<{ media: Image, tokens: number }>("/api/image/upload", {
                method: "POST",
                body: form,
            })
            expectStatus(uploadResponse, 200)

            const uploaded = uploadResponse._data!
            imageId = extractId(uploaded.media.id)
            expect(imageId).toBeDefined()
            const details = await admin.fetch<Image>(`/api/image/${imageId}`)
            expect(uploaded.media.user).toEqual(details.user)
            expect(uploaded.media.user.id).toBe(admin.user.id)
            expect(uploaded.media.type).toBe("png")
            expect(uploaded.media.status).toBe("active")
            expect(uploaded.media.description).toBe("A per-file description for the uploaded test image.")
            expect(uploaded.tokens).toBe(uploaded.media.tokens)
            expect(uploaded.tokens).toBe(0)

            const afterUpload = await admin.fetch("/api/profile/authenticate")
            expect(afterUpload.tokens).toBe(before.tokens)

            const imageResponse = await fetch(`/cdn/image/${imageId}`)
            expectStatus(imageResponse, 200)
            const servedImage = new Uint8Array(await imageResponse.arrayBuffer())
            expect(Array.from(servedImage.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10])

            const deleteResponse = await admin.fetchRaw(`/api/image/${imageId}/delete`)
            imageDeleted = deleteResponse.ok
            expectStatus(deleteResponse, 200)

            const afterDelete = await admin.fetch("/api/profile/authenticate")
            expect(afterDelete.tokens).toBe(before.tokens)
        }
        finally {
            if (imageId && !imageDeleted) {
                await admin.fetchRaw(`/api/image/${imageId}/delete`)
            }
        }
    })

    it("rejects foreign private-image attachments and refunds the uploader once on concurrent admin deletion", async () => {
        const owner = await createTestAccount()
        const fetchOwner = async () => {
            const response = await fetch("/api/profile/authenticate", { headers: { Authorization: owner.accessToken } })
            expectStatus(response, 200, "media owner profile stage")
            return await response.json() as User
        }
        const ownerBefore = await fetchOwner()
        const adminBefore = await admin.fetch<User>("/api/profile/authenticate")
        const imageId = `ownership${randomUUID().replaceAll("-", "")}`
        const imageRecord = `media:${imageId}`
        const refund = 731

        try {
            await admin.query(`
                CREATE ONLY ${imageRecord} SET
                    user = ${owner.user.id},
                    category = "image",
                    type = "png",
                    origin = "https://example.invalid",
                    tokens = ${refund},
                    status = "active",
                    description = "",
                    visits = 1;
            `)

            const crossUserPost = await admin.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: {
                    title: `Foreign image ${imageId}`,
                    content: "A private image owned by another user must not be attachable.",
                    topics: [],
                    images: [imageRecord],
                },
            })
            expectStatus(crossUserPost, 403, "foreign private-image attachment stage")
            expect((await fetchOwner()).tokens).toBe(ownerBefore.tokens)

            const deletionResponses = await Promise.all([
                admin.fetchRaw(`/api/image/${imageId}/delete`),
                admin.fetchRaw(`/api/image/${imageId}/delete`),
            ])
            expect(deletionResponses.some(response => response.status === 200)).toBe(true)
            expect((await fetchOwner()).tokens).toBe(ownerBefore.tokens + refund)
            expect((await admin.fetch<User>("/api/profile/authenticate")).tokens).toBe(adminBefore.tokens)
        }
        finally {
            await admin.query(`DELETE ${imageRecord}; DELETE mediaTrash:${imageId};`)
            await cleanupTestAccount(owner.user)
        }
    })

    it("rolls back image deletion and refund when the cleanup queue insert fails", async () => {
        const owner = await createTestAccount()
        const ownerBeforeResponse = await fetch("/api/profile/authenticate", { headers: { Authorization: owner.accessToken } })
        expectStatus(ownerBeforeResponse, 200, "media owner profile stage")
        const ownerBefore = await ownerBeforeResponse.json() as User
        const imageId = `rollback${randomUUID().replaceAll("-", "")}`
        const imageRecord = `media:${imageId}`
        const trashRecord = `mediaTrash:${imageId}`
        const refund = 863

        try {
            await admin.query(`
                CREATE ONLY ${imageRecord} SET
                    user = ${owner.user.id},
                    category = "image",
                    type = "png",
                    origin = "https://example.invalid",
                    tokens = ${refund},
                    status = "active",
                    description = "",
                    visits = 1;
                CREATE ONLY ${trashRecord} SET type = "image", extension = "png";
            `)

            const deletionResponse = await admin.fetchRaw(`/api/image/${imageId}/delete`)
            expect(deletionResponse.status).toBe(500)

            const remainingImage = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM ${imageRecord};`)
            expect(remainingImage[0]).toEqual([imageRecord])
            const ownerAfterResponse = await fetch("/api/profile/authenticate", { headers: { Authorization: owner.accessToken } })
            expectStatus(ownerAfterResponse, 200, "media owner rollback stage")
            const ownerAfter = await ownerAfterResponse.json() as User
            expect(ownerAfter.tokens).toBe(ownerBefore.tokens)
        }
        finally {
            await admin.query(`DELETE ${imageRecord}; DELETE ${trashRecord};`)
            await cleanupTestAccount(owner.user)
        }
    })

    it("keeps shared images until the last post is deleted and refunds duplicate attachments once", async () => {
        const owner = await createTestAccount()
        const ownerBeforeResponse = await fetch("/api/profile/authenticate", { headers: { Authorization: owner.accessToken } })
        expectStatus(ownerBeforeResponse, 200, "media owner profile stage")
        const ownerBefore = await ownerBeforeResponse.json() as User
        const imageId = `shared${randomUUID().replaceAll("-", "")}`
        const imageRecord = `media:${imageId}`
        const firstPostId = `sharedFirst${randomUUID().replaceAll("-", "")}`
        const duplicatePostId = `sharedDuplicate${randomUUID().replaceAll("-", "")}`
        const refund = 947

        try {
            await admin.query(`
                CREATE ONLY ${imageRecord} SET
                    user = ${owner.user.id},
                    category = "image",
                    type = "png",
                    origin = "https://example.invalid",
                    tokens = ${refund},
                    status = "active",
                    description = "",
                    visits = 1;
                CREATE ONLY post:${firstPostId} SET
                    user = ${owner.user.id},
                    title = "Shared image first post",
                    content = "This post shares its image.",
                    images = [${imageRecord}];
                CREATE ONLY post:${duplicatePostId} SET
                    user = ${owner.user.id},
                    title = "Shared image duplicate post",
                    content = "This post references its image twice.",
                    images = [${imageRecord}, ${imageRecord}];
            `)

            expectStatus(await admin.fetchRaw(`/api/post/${firstPostId}/delete`), 200, "first shared post deletion stage")
            const sharedImage = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM ${imageRecord};`)
            expect(sharedImage[0]).toHaveLength(1)

            expectStatus(await admin.fetchRaw(`/api/post/${duplicatePostId}/delete`), 200, "last shared post deletion stage")
            const deletedImage = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM ${imageRecord};`)
            expect(deletedImage[0]).toEqual([])

            const ownerAfterResponse = await fetch("/api/profile/authenticate", { headers: { Authorization: owner.accessToken } })
            expectStatus(ownerAfterResponse, 200, "media owner refund stage")
            const ownerAfter = await ownerAfterResponse.json() as User
            expect(ownerAfter.tokens).toBe(ownerBefore.tokens + refund)
        }
        finally {
            await admin.query(`
                DELETE post:${firstPostId};
                DELETE post:${duplicatePostId};
                DELETE ${imageRecord};
                DELETE mediaTrash:${imageId};
            `)
            await cleanupTestAccount(owner.user)
        }
    })

    it("keeps an uploaded image while a post references it", async () => {
        const before = await admin.fetch("/api/profile/authenticate")
        const bytes = await readFile(join(process.cwd(), "public", "images", "surrealdb-icon.png"))
        const form = new FormData()
        form.append("file", new Blob([bytes], { type: "image/png" }), "surrealdb-icon.png")
        let imageId: string | undefined
        let postId: string | undefined
        let postDeleted = false

        try {
            const uploadResponse = await admin.fetchRaw<{ media: Image, tokens: number }>("/api/image/upload", {
                method: "POST",
                body: form,
            })
            expectStatus(uploadResponse, 200)
            const uploaded = uploadResponse._data!
            imageId = extractId(uploaded.media.id)
            expect(imageId).toBeDefined()

            const postResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: {
                    title: `Image attachment ${uniqueTestId()}`,
                    content: "This post keeps its image attached.",
                    topics: [],
                    images: [`media:${imageId}`],
                },
            })
            expectStatus(postResponse, 200)
            postId = extractId(postResponse._data!)
            const postDetailResponse = await fetch(`/api/post/${postId}`)
            expectStatus(postDetailResponse, 200)
            const post = await postDetailResponse.json() as Post
            expect(post.images.map(image => image.id)).toContain(`media:${imageId}`)

            const blockedDeleteResponse = await admin.fetchRaw(`/api/image/${imageId}/delete`)
            expectStatus(blockedDeleteResponse, 409)

            const stillAvailableResponse = await fetch(`/cdn/image/${imageId}`)
            expectStatus(stillAvailableResponse, 200)

            const deletePostResponse = await admin.fetchRaw(`/api/post/${postId}/delete`)
            postDeleted = deletePostResponse.ok
            expectStatus(deletePostResponse, 200)
            expect((await admin.fetch("/api/profile/authenticate")).tokens).toBe(before.tokens)
        }
        finally {
            if (postId && !postDeleted) {
                await admin.fetchRaw(`/api/post/${postId}/delete`)
            }
            else if (imageId && !postId) {
                await admin.fetchRaw(`/api/image/${imageId}/delete`)
            }
        }
    })
})