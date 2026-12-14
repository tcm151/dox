import { requireRole } from "@@/shared/utils/roles"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")
    return await TopicManager.getModerationProfile(`topic:${topic}`, auth)
})
