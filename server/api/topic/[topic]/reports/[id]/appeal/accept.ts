import { ReportManager } from "@@/server/utils/repos/ReportManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const id = requireParameter(event, "id")
    const topic = requireParameter(event, "topic")

    const body = await readBody<{ message: string }>(event)

    new RequestValidator("ReportAppealAccept", body)
        .keys(body, ["message"])
        .string(body.message, "message")
        .confirm()

    const topicScope = hasRole(auth, "admin") ? undefined : `topic:${topic}`

    return await ReportManager.acceptAppeal({ reportId: id, actorId: auth.id, topicId: topicScope, message: body.message })
})