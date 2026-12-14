import { ReportManager } from "@@/server/utils/repos/ReportManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const id = requireParameter(event, "id")
    const topic = requireParameter(event, "topic")

    const body = await readBody<{ message: string }>(event)
    const topicScope = hasRole(auth, "admin") ? undefined : `topic:${topic}`

    return await ReportManager.rejectAppeal({ reportId: id, actorId: auth.id, topicId: topicScope, message: body?.message })
})