import type { Gallery } from "@@/shared/types"
import type { PublishGalleryRequest } from "@@/shared/types/requests"
import { Validator } from "@@/shared/utils/Validator"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const settings = await SettingsManager.get()
    if (!settings.media.images.enabled || !settings.media.gallery.enabled) {
        throw createError({ status: 403, message: "Gallery publishing is disabled.", statusText: "Gallery publishing is disabled." })
    }

    const body = await readBody<PublishGalleryRequest>(event)

    new Validator("Gallery")
        .string(body.title, "title", { minLength: 4, maxLength: 128 })
        .string(body.description, "description", { maxLength: 256 })
        .confirm()

    if (!Array.isArray(body.images) || body.images.length === 0) {
        throw createError({ status: 400, message: "A gallery must contain at least one image.", statusText: "A gallery must contain at least one image." })
    }

    await UserSettingsManager.isBlocked(auth, body.topics)
    await ModerationManager.checkTopicCooldown(auth.id, body.topics)

    const createdGallery = await new DatabaseQuery()
        .addSql(`
            LET $unavailableTopics = (
                SELECT VALUE id
                FROM topic
                WHERE id IN $topics AND status != "active"
            );
            IF $unavailableTopics.len() > 0 {
                fn::http(409, "Locked topics cannot be assigned to new content.");
            };

            FOR $image IN $images {
                IF !record::exists($image) {
                    fn::http(404, "One or more images do not exist.");
                };
                IF $image.category != "image" OR $image.user != $user OR $image.status != "active" {
                    fn::http(403, "You can only publish your own available images.");
                };
            };

            RETURN CREATE gallery SET
                user = $user,
                title = $title,
                description = $description,
                tags = $tags,
                topics = $topics,
                images = $images,
                votes.positive = [$user];
        `)
            .addTransaction()
        .addRecords("images", body.images)
        .addRecords("topics", body.topics)
        .addParameter("title", body.title)
        .addParameter("description", body.description)
        .addParameter("tags", body.tags ?? [])
        .addRecord("user", auth.id)
        .queryOne<Pick<Gallery, "id">>()

    return createdGallery.id
})