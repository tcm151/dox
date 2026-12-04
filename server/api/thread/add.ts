import type { Thread } from "@@/shared/types"
import type { CreateThreadRequest } from "@@/shared/types/requests"
import { ModerationManager } from "@@/server/utils/ModerationManager"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const thread = await readBody<CreateThreadRequest>(event)

    new Validator("Thread")
        .array(thread.topics, "topics", (v, topic) => {
            v.string(topic)
        })
        .optional(thread.images, (v, images) => {
            v.array(images, "images", (v, image) => {
                v.string(image)
            })
        })
        .confirm()

    await SettingsManager.canPublish("threads", thread.topics)

    const imageIds = thread.images ?? []
    if (imageIds.length > 0) {
        const settings = await SettingsManager.get()
        if (!settings.media.images.enabled || !settings.media.images.attachments.threads) {
            throw createError({ status: 403, message: "Image attachments to threads are disabled.", statusText: "Image attachments to threads are disabled." })
        }
        if (imageIds.length > settings.media.images.attachments.threadLimit) {
            throw createError({ status: 400, message: `Threads can have at most ${settings.media.images.attachments.threadLimit} images.`, statusText: `Threads can have at most ${settings.media.images.attachments.threadLimit} images.` })
        }
    }

    await UserSettingsManager.isBlocked(auth, thread.topics)
    await ModerationManager.checkTopicCooldown(auth.id, thread.topics)

    const createdThread = await new DatabaseQuery()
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
                IF $image.category != "image" OR $image.status != "active" {
                    fn::http(403, "You are not allowed to attach these images.");
                };
                IF $image.user != $user {
                    LET $publishedGalleries = (
                        SELECT VALUE id
                        FROM gallery
                        WHERE status = "active" AND images CONTAINS $image
                    );
                    IF array::len($publishedGalleries) = 0 {
                        fn::http(403, "You are not allowed to attach these images.");
                    };
                };
            };

            RETURN CREATE thread SET
                user = $user,
                content = $content,
                tags = $tags,
                topics = $topics,
                images = $images,
                votes.positive = [$user];
        `)
        .addTransaction()
        .addRecord('user', auth.id)
        .addParameter('content', thread.content)
        .addParameter('tags', thread.tags ?? [])
        .addRecords('topics', thread.topics)
        .addRecords('images', imageIds)
        .queryOne<Pick<Thread, "id">>()

    return createdThread.id
})