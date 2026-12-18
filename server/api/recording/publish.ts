import type { PublishRecordingRequest } from "@@/shared/types/requests"
import { RecordingManager } from "@@/server/utils/repos/RecordingManager"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { allOf, arrayRule, rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const body = await readBody<PublishRecordingRequest>(event)
    new RequestValidator("Recording")
        .object(body, "body", (v, recording) => {
            v.string(recording.media, "media")
            v.fields(recording, rules.recording)
            v.array(recording.topics, "topics", rules.string)
            v.notEmpty(recording.topics, "topics")
            v.optional(recording.tags, arrayRule(allOf(rules.string, rules.content.tag)), "tags")
        })
        .confirm()

    await SettingsManager.canPublishRecording(body.topics)
    await UserSettingsManager.isBlocked(auth, body.topics)
    await ModerationManager.checkTopicCooldown(auth.id, body.topics)

    return await RecordingManager.publish(auth.id, body)
})
