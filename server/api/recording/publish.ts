import type { PublishRecordingRequest } from "@@/shared/types/requests"
import { RecordingManager } from "@@/server/utils/repos/RecordingManager"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const body = await readBody<PublishRecordingRequest>(event)
    new Validator("Recording")
        .object(body, "body", (v, recording) => {
            v.string(recording.media, "media")
            v.string(recording.title, "title", { minLength: 4, maxLength: 128 })
            v.string(recording.description, "description", { maxLength: 256 })
            v.array(recording.topics, "topics", (v, topic) => {
                v.string(topic)
            })
            v.notEmpty(recording.topics, "topics")
            v.optional(recording.tags, (v, tags) => {
                v.array(tags, "tags", (v, tag) => {
                    v.string(tag)
                    v.in(tag, ["nsfw", "spoiler"])
                })
            })
        })
        .confirm()

    await SettingsManager.canPublishRecording(body.topics)
    await UserSettingsManager.isBlocked(auth, body.topics)
    await ModerationManager.checkTopicCooldown(auth.id, body.topics)

    return await RecordingManager.publish(auth.id, body)
})
