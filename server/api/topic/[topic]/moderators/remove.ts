import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const topic = requireParameter(event, "topic")
    const body = await readBody<{ user: string }>(event)

    new RequestValidator("TopicModerator", body)
        .keys(body, ["user"])
        .recordId(body.user, "user", "user")
        .confirm()

    return await ModerationManager.removeModeratorFromTopic(`topic:${topic}`, body.user, auth.id)
})
