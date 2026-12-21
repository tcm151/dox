import type { Audio, Image, Media, User } from "@@/shared/types"
import type { ProcessedMedia } from "@@/server/utils/media"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export class MediaManager {
    static async validateImageAttachments(userId: User["id"], images: string[], policy: "reusable" | "owned"): Promise<void> {
        if (images.length === 0) return

        await new DatabaseQuery()
            .addSql(`
                FOR $image IN $images {
                    IF !record::exists($image) {
                        IF $policy == "owned" {
                            fn::http(404, "One or more images do not exist.");
                        };
                        fn::http(403, "One or more images could not be found.");
                    };
                    IF $image.category != "image" OR $image.status != "active" OR $image.linked != NONE {
                        fn::http(403, "Only active, unlinked images can be attached.");
                    };
                    IF $image.user != $user {
                        IF $policy == "owned" {
                            fn::http(403, "You can only publish your own images in a gallery.");
                        };
                        LET $publishedGallery = (
                            SELECT VALUE id
                            FROM ONLY gallery
                            WHERE status = "active" AND images CONTAINS $image
                            LIMIT 1
                        );
                        IF $publishedGallery = NONE {
                            fn::http(403, "Images owned by someone else must appear in an active gallery before you can attach them.");
                        };
                    };
                };
            `)
            .addRecord("user", userId)
            .addRecords("images", images)
            .addParameter("policy", policy)
            .execute()
    }

    static async getImageDetails(mediaId: string): Promise<Image> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, user.{id, name, roles}, category, votes, type, tokens, time, url, description, status, visits, score, name
                FROM $media
                WHERE category = "image"
            `)
            .addRecord("media", `media:${mediaId}`)
            .queryOne<Image>()
    }

    static async getAudioDetails(mediaId: string, userId: User["id"]): Promise<Audio> {
        const audio = await new DatabaseQuery()
            .addSql(`
                SELECT id, user.{id, name, roles}, category, type, name, url, time, tokens, votes, score, status, description, visits
                FROM $media
                WHERE category = "audio";
            `)
            .addRecord("media", `media:${mediaId}`)
            .queryOptional<Audio>()

        if (!audio) {
            throw httpError(404, "Audio upload not found.")
        }
        if (audio.user.id !== userId) {
            throw httpError(403, "You are not allowed to access this audio.")
        }

        return audio
    }

    static async delete(mediaId: string, userId: User["id"]): Promise<void> {
        const media = await new DatabaseQuery()
            .addSql(`
                SELECT category
                FROM $media
            `)
            .addRecord("media", `media:${mediaId}`)
            .queryOne<Pick<Media, "category">>()

        await trashMedia(mediaId, media.category, userId)
    }

    static async uploadImage(user: User, media: ProcessedMedia, linked?: Media["linked"]): Promise<{ media: Image, tokens: number }> {
        const image = await new DatabaseQuery()
            .addSql(`
                IF $linked != NONE AND $linked != $user {
                    IF record::tb($linked) != "topic" {
                        fn::http(403, "You can only upload a photo for your own profile.");
                    };
                    IF !record::exists($linked) {
                        fn::http(404, "Topic not found.");
                    };
                    IF NOT ($user.roles CONTAINS "admin" OR ($user.roles CONTAINS "moderator" AND $linked.moderators CONTAINS $user)) {
                        fn::http(403, "You cannot upload a photo for this topic.");
                    };
                };
                IF $user.tokens < $tokens {
                    fn::http(409, "You do not have enough tokens to upload this image.");
                };

                UPDATE $user SET
                    tokens -= $tokens;

                RETURN CREATE media SET
                    user = $user,
                    linked = $linked,
                    category = "image",
                    type = $type,
                    tokens = $tokens,
                    origin = $origin,
                    status = "active",
                    description = $description,
                    visits = 1;
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addRecord("linked", linked)
            .addParameter("tokens", media.tokens)
            .addParameter("type", media.type)
            .addParameter("description", media.description ?? "")
            .addParameter("origin", useRuntimeConfig().public.baseUrl)
            .queryOne<Image>()

        await writeMedia(user, image, media.buffer, "image")
        return { media: image, tokens: media.tokens }
    }

    static async uploadAudio(user: User, media: ProcessedMedia): Promise<{ media: Audio, tokens: number }> {
        await SettingsManager.canUploadAudio()

        const audio = await new DatabaseQuery()
            .addSql(`
                IF $user.tokens < $tokens {
                    fn::http(409, "You do not have enough tokens to upload this audio.");
                };

                UPDATE $user SET
                    tokens -= $tokens;

                RETURN CREATE media SET
                    user = $user,
                    category = "audio",
                    type = $type,
                    tokens = $tokens,
                    origin = $origin;
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addParameter("type", media.type)
            .addParameter("tokens", media.tokens)
            .addParameter("origin", useRuntimeConfig().public.baseUrl)
            .queryOne<Audio>()

        await writeMedia(user, audio, media.buffer, "audio")
        return { media: audio, tokens: media.tokens }
    }
}
