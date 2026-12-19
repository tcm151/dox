import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")
    const body = await readBody<{ photo: string }>(event)

    new RequestValidator("TopicPhoto", body)
        .keys(body, ["photo"])
        .recordId(body.photo, "photo", "media")
        .confirm()

    await TopicManager.updatePhoto(`topic:${topic}`, auth.id, body.photo)
    return true
})
