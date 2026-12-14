import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { EngagementManager } from "@@/server/utils/repos/EngagementManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    const viewer = await authenticateOptionalRequest(event)
    return await EngagementManager.listUserFollowing(`user:${id}`, viewer)
})