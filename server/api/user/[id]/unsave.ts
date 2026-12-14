import { EngagementManager } from "@@/server/utils/repos/EngagementManager"

export default defineEventHandler(async (event) => {
    const subscriber = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const targetId = `user:${id}`

    return await EngagementManager.unsaveUser(targetId, subscriber.id)
})