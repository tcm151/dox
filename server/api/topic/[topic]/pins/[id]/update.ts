import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")
    const id = requireParameter(event, "id")
    const body = await readBody<{ active: boolean }>(event)
    
    new RequestValidator("TopicPin", body)
        .keys(body, ["active"])
        .boolean(body.active, "active")
        .confirm()

    return await TopicManager.setPinActive(`topic:${topic}`, `pin:${id}`, auth.id, body.active)
})