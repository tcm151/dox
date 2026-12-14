import { parseRecordId } from "@@/shared/utils/records"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")
    const body = await readBody<{ item?: string }>(event)
    const itemId = typeof body?.item === "string" ? body.item : undefined
    const item = itemId ? parseRecordId(itemId) : undefined
    if (!itemId || !item || !["post", "thread", "gallery", "link"].includes(item.table)) {
        throw httpError(400, "A post, thread, gallery, or link record is required.")
    }

    return await TopicManager.addPin(`topic:${topic}`, itemId, auth.id)
})