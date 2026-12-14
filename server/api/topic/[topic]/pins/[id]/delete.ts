import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")
    const id = requireParameter(event, "id")
    return await TopicManager.deletePin(`topic:${topic}`, `pin:${id}`, auth.id)
})