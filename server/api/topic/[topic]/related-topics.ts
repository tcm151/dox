import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const topic = requireParameter(event, "topic")
    return await TopicManager.getRelatedTopics(`topic:${topic}`)
})