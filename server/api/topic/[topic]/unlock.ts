import { ModerationManager } from "@@/server/utils/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const topic = requireParameter(event, "topic")

    return await ModerationManager.unlockTopic(`topic:${topic}`, auth.id)
})
