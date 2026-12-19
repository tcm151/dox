import { ReportManager } from "@@/server/utils/repos/ReportManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "moderator")

    const id = requireParameter(event, "id")
    const topic = requireParameter(event, "topic")

    const body = await readBody<{ message: string }>(event)

    new RequestValidator("ReportRemoveTopic", body)
        .keys(body, ["message"])
        .string(body.message, "message")
        .confirm()

    return await ReportManager.removeTopic({ reportId: id, actorId: auth.id, topicId: topic, message: body.message })
})