import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const topic = requireParameter(event, "topic")
    const viewer = await authenticateOptionalRequest(event)
    return await TopicManager.getDetails(`topic:${topic}`, viewer)
})