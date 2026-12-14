import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    const viewer = await authenticateOptionalRequest(event)
    return await TopicManager.listFollowedByUser(`user:${id}`, viewer)
})