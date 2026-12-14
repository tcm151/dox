import { EngagementManager } from "@@/server/utils/repos/EngagementManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    return await EngagementManager.unfollowUser(`user:${id}`, auth.id)
})