import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const topic = requireParameter(event, "topic")

    return await TopicManager.unfollow(auth.id, `topic:${topic}`)
})