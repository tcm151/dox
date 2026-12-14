import fs from "node:fs"
import sharp from "sharp"
import type { H3Event, MultiPartData } from "h3"
import type { AppSettings, User, Media, MediaExtension } from "@@/shared/types"
import { mediaBytesPerToken } from "@@/shared/utils/tokens"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { validateMediaContent } from "./mediaFormat"
import type { MediaCategory } from "./mediaFormat"

type ValidatedMedia = {
    file: MultiPartData
    extension: MediaExtension
    description?: string
}

export type ProcessedMedia = { buffer: Buffer, tokens: number, type: string, description?: string }

export async function processMedia(event: H3Event, type: MediaCategory): Promise<ProcessedMedia> {
    const settings = await SettingsManager.get()
    const { file, extension, description } = await validateMedia(event, type, settings)

    try {
        let processed: { buffer: Buffer, tokens: number, type: string }
        switch (extension) {
            case "gif":
                processed = await handleGif(file)
                break
            case "webp":
                processed = await handleWebp(file)
                break
            case "png":
                processed = await handlePng(file)
                break
            case "jpeg":
                processed = await handleJpeg(file)
                break
            case "mp3":
                processed = handleMpeg(file)
                break
        }

        return {
            ...processed,
            tokens: settings.tokens.enabled && settings.media.tokens.enabled ? processed.tokens : 0,
            description,
        }
    }
    catch (error) {
        throw createError({
            status: 400,
            message: "Invalid media contents.",
            statusText: "Invalid media contents.",
            cause: error,
        })
    }
}

async function validateMedia(event: H3Event, type: MediaCategory, settings: AppSettings): Promise<ValidatedMedia> {
    const data = await readMultipartFormData(event)

    if (type == "image" && !settings.media.images.enabled) {
        throw createError({
            status: 503,
            statusText: "Image uploads are currently disabled."
        })
    }
    if (type == "audio" && !settings.media.audio.enabled) {
        throw createError({
            status: 503,
            statusText: "Audio uploads are currently disabled."
        })
    }

    const file = data?.find(part => part.filename !== undefined) ?? data?.[0]
    if (!file) {
        throw createError({
            status: 400,
            statusText: "You did pass any files to be uploaded."
        })
    }

    const description = data?.find(part => part.name === "description" && part.filename === undefined)?.data.toString("utf8")

    const fileSize = file.data.byteLength / 1_048_576

    if (type == "image" && fileSize > settings.media.images.uploadLimit) {
        throw createError({
            status: 400,
            statusText: `File size exceeds the ${settings.media.images.uploadLimit}MB limit.`
        })
    }
    if (type == "audio" && fileSize > settings.media.audio.uploadLimit) {
        throw createError({
            status: 400,
            statusText: `File size exceeds the ${settings.media.audio.uploadLimit}MB limit.`
        })
    }

    try {
        return {
            file,
            extension: await validateMediaContent(type, file.type ?? "", file.data),
            description,
        }
    }
    catch (error) {
        throw createError({
            status: 400,
            message: error instanceof Error ? error.message : "Invalid media file.",
            statusText: error instanceof Error ? error.message : "Invalid media file.",
            cause: error,
        })
    }
}

async function handleGif(media: MultiPartData) {
    const gif = await sharp(media.data, { animated: true }).gif().toBuffer()
    return {
        type: "gif",
        tokens: Math.round(gif.byteLength / mediaBytesPerToken),
        buffer: gif
    }
}

async function handleWebp(media: MultiPartData) {
    const webp = await sharp(media.data).webp().toBuffer()
    return {
        type: "webp",
        tokens: Math.round(webp.byteLength / mediaBytesPerToken),
        buffer: webp
    }
}

async function handlePng(media: MultiPartData) {
    const png = await sharp(media.data).png({ compressionLevel: 9 }).toBuffer()
    return {
        type: "png",
        tokens: Math.round(png.byteLength / mediaBytesPerToken),
        buffer: png
    }
}

async function handleJpeg(media: MultiPartData) {
    const jpeg = await sharp(media.data).jpeg({ quality: 80, force: true }).toBuffer()
    return {
        type: "jpeg",
        tokens: Math.round(jpeg.byteLength / mediaBytesPerToken),
        buffer: jpeg
    }
}

function handleMpeg(media: MultiPartData) {
    const mpeg = media.data
    return {
        type: "mp3",
        tokens: Math.round(mpeg.byteLength / mediaBytesPerToken),
        buffer: mpeg
    }
}

export async function writeMedia(user: User, media: Pick<Media, "id" | "type" | "tokens">, buffer: Buffer, type: MediaCategory) {
    try {
        const config = useRuntimeConfig()
        const basePath = `${config.data.path}/${type}`

        if (!fs.existsSync(basePath)) {
            fs.mkdirSync(basePath, { recursive: true })
        }
        fs.writeFileSync(`${basePath}/${extractId(media.id)}.${media.type}`, buffer, {
            flag: "w+"
        })  
    }
    catch (error: any) {
        await new DatabaseQuery()
            .addSql(`
                UPDATE $user SET
                    tokens += $media.tokens;

                DELETE $media;
            `)
            .addTransaction()
            .addRecord("media", media.id)
            .addRecord("user", user.id)
            .execute()

        throw createError({
            status: 500,
            statusText: 'Unable to save file on server.',
            message: error.message,
            stack: error.stack,
        })
    }
}