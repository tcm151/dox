import fs from "node:fs"
import path from "node:path"
import type { MediaExtension } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

export type MediaTrashItem = {
    id: string
    type: "image" | "audio"
    extension: MediaExtension
    time: string
}

const mediaExtensions = ["gif", "webp", "png", "jpeg", "mp3"]
const allowedExtensions: Record<string, Set<string>> = {
    image: new Set(mediaExtensions),
    audio: new Set(mediaExtensions),
}

export async function trashMedia(mediaId: string, category: "image" | "audio", userId: string) {
    await new DatabaseQuery()
        .addSql(`
            IF $media.category != $category {
                fn::http(404, "Media not found.");
            };
            IF $media.user != $user AND $user.roles CONTAINSNOT "admin" {
                fn::http(403, "You are not allowed to delete this media.");
            };
            IF $category = "image" {
                LET $imageUsages = (
                    SELECT VALUE id
                    FROM post, thread, draft, gallery
                    WHERE images CONTAINS $media
                );
                IF $imageUsages.len() > 0 {
                    fn::http(409, "Image is still attached to content.");
                };
                LET $photoUsages = (SELECT VALUE id FROM user, topic WHERE photo = $media LIMIT 1);
                IF $photoUsages.len() > 0 {
                    fn::http(409, "Image is still used as a profile photo.");
                };
            };
            IF $category = "audio" {
                LET $audioUsages = (
                    SELECT VALUE id
                    FROM recording, draft
                    WHERE media = $media
                );
                IF $audioUsages.len() > 0 {
                    fn::http(409, "This audio asset is still attached to a Recording or draft.");
                };
            };
            LET $deletedMedia = (
                DELETE ONLY $media RETURN BEFORE
            );
            IF $deletedMedia != NONE {
                UPDATE $deletedMedia.user SET
                    tokens += $deletedMedia.tokens;
                CREATE $trash SET
                    type = $deletedMedia.category,
                    extension = $deletedMedia.type;
            };
        `)
        .addTransaction()
        .addRecord("trash", `mediaTrash:${mediaId}`)
        .addRecord("media", `media:${mediaId}`)
        .addRecord("user", userId)
        .addParameter("category", category)
        .execute()
}

export async function trashImage(imageId: string, userId: string) {
    return await trashMedia(imageId, "image", userId)
}

export async function processMediaTrashBatch(trashItems: MediaTrashItem[],dataPath: string) {
    for (const media of trashItems) {
        try {
            const mediaId = extractId(media.id)
            const extensions = allowedExtensions[media.type]
            if (!extensions || !mediaId || !/^[a-zA-Z0-9_-]+$/.test(mediaId)) {
                throw new Error("Invalid media cleanup record.")
            }
            if (!extensions.has(media.extension)) {
                throw new Error(`Unsupported ${media.type} extension: ${media.extension}`)
            }

            const mediaDirectory = path.resolve(dataPath, media.type)
            const filePath = path.resolve(mediaDirectory, `${mediaId}.${media.extension}`)
            const relativePath = path.relative(mediaDirectory, filePath)
            if (relativePath === ".." || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
                throw new Error("Invalid media cleanup path.")
            }

            await fs.promises.rm(filePath, { force: true })
            await new DatabaseQuery()
                .addSql("DELETE ONLY $media;")
                .addRecord("media", media.id)
                .execute()
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            console.error(`Unable to remove pending media file ${media.id}.`, error)
            try {
                await new DatabaseQuery()
                    .addSql(`
                        UPDATE ONLY $media SET
                            attempts += 1,
                            lastError = $error,
                            retryAfter = time::now() + 10m;
                    `)
                    .addRecord("media", media.id)
                    .addParameter("error", message.slice(0, 1024))
                    .execute()
            }
            catch (recordError) {
                console.error(`Unable to record cleanup failure for ${media.id}.`, recordError)
            }
        }
    }
}

export async function emptyTrash() {
    try {
        const trashItems = await new DatabaseQuery()
            .addSql(`
                SELECT id, type, extension, time
                FROM mediaTrash
                WHERE retryAfter = NONE OR retryAfter <= time::now()
                ORDER BY time ASC, id ASC
                LIMIT 100;
            `)
            .queryAll<MediaTrashItem>()

        const config = useRuntimeConfig()
        await processMediaTrashBatch(trashItems, config.data.path)
    }
    catch (error) {
        console.error("Unable to load pending media cleanup records.", error)
    }
}