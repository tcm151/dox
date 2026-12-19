import { TopicManager } from "@@/server/utils/repos/TopicManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")
    const body = await readBody<{ item: string }>(event)

    new RequestValidator("TopicPin", body)
        .keys(body, ["item"])
        .recordId(body.item, "item", ["post", "thread", "gallery", "link"])
        .confirm()

    return await TopicManager.addPin(`topic:${topic}`, body.item, auth.id)
})