import fs from "node:fs"
import { join } from "node:path"
import { sendStream, setResponseHeader, setResponseStatus } from "h3"
import type { Media, Recording } from "@@/shared/types"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"


function getByteRange(rangeHeader: string | undefined, size: number): { start: number, end: number } | null | undefined {
    if (!rangeHeader) return undefined

    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader)
    if (!match) return undefined

    const startText = match[1] ?? ""
    const endText = match[2] ?? ""
    if (!startText && !endText) return undefined
    if (size === 0) return null

    if (!startText) {
        const suffixLength = Number(endText)
        if (suffixLength <= 0) return null

        return {
            start: Math.max(size - suffixLength, 0),
            end: size - 1,
        }
    }

    const start = Number(startText)
    if (!Number.isSafeInteger(start) || start >= size) return null

    const end = endText ? Number(endText) : size - 1
    if (end < start) return null

    return {
        start,
        end: Math.min(end, size - 1),
    }
}


export default defineEventHandler(async (event) => {
    const viewer = await authenticateOptionalRequest(event, { allowCookie: true })
    const fileName = requireParameter(event, "fileName")
    const id = fileName?.split('.').at(0)

    const config = useRuntimeConfig()

    const media = await new DatabaseQuery()
        .addSql(`
            SELECT id, user, type
            FROM $media
            WHERE category = "audio"
        `)
        .addRecord("media", `media:${id}`)
        .queryOne<Pick<Media, "id" | "type"> & { user: string }>()

    const publishedRecordings = await new DatabaseQuery()
        .addSql(`
            SELECT status
            FROM recording
            WHERE media = $media
            LIMIT 1
        `)
        .addRecord("media", media.id)
        .queryAll<Pick<Recording, "status">>()

    if (publishedRecordings.length === 0) {
        const auth = await authenticateRequest(event, { allowCookie: true })
        if (media.user != auth.id && !hasRole(auth, "admin")) {
            throw httpError(404, "Audio not found.")
        }
    }
    else if (publishedRecordings[0]?.status !== "active") {
        const auth = viewer ?? await authenticateRequest(event, { allowCookie: true })
        requireRole(auth, "admin")
    }
    else {
        await PublicationAccessManager.requireMediaAccess(event, media.id, viewer)
    }

    const filePath = join(config.data.path, "audio", `${extractId(media.id)}.${media.type}`)
    const fileInfo = await fs.promises.stat(filePath).catch((error: unknown) => {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            throw httpError(404, `Unable to find audio:${id}.`)
        }
        throw error
    })

    if (!fileInfo.isFile()) {
        throw httpError(404, `Unable to find audio:${id}.`)
    }

    setResponseHeader(event, "Accept-Ranges", "bytes")
    const range = getByteRange(getRequestHeader(event, "range"), fileInfo.size)
    if (range === null) {
        setResponseStatus(event, 416, "Range Not Satisfiable")
        setResponseHeader(event, "Content-Range", `bytes */${fileInfo.size}`)
        return
    }

    const length = range ? range.end - range.start + 1 : fileInfo.size
    setResponseStatus(event, range ? 206 : 200)
    setResponseHeader(event, "Content-Type", "audio/mpeg")
    setResponseHeader(event, "Content-Length", length)

    if (range) {
        setResponseHeader(event, "Content-Range", `bytes ${range.start}-${range.end}/${fileInfo.size}`)
        return sendStream(event, fs.createReadStream(filePath, { start: range.start, end: range.end }))
    }

    return sendStream(event, fs.createReadStream(filePath))
})