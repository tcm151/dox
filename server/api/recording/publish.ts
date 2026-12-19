import type { PublishRecordingRequest } from "@@/shared/types/requests"
import { RecordingManager } from "@@/server/utils/repos/RecordingManager"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { arrayRule, optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const body = await readBody<PublishRecordingRequest>(event)
    new RequestValidator("Recording")
        .fields(body, {
            media: rules.record.media,
            title: rules.recording.title,
            description: rules.recording.description,
            topics: arrayRule(recordIdRule("topic"), { minLength: 1 }),
            tags: optionalRule(rules.content.tags),
        })
        .confirm()

    await SettingsManager.canPublishRecording(body.topics)
    await UserSettingsManager.isBlocked(auth, body.topics)
    await ModerationManager.checkTopicCooldown(auth.id, body.topics)

    return await RecordingManager.publish(auth.id, body)
})
