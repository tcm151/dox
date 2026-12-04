import { ReportManager } from "@@/server/utils/ReportManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const { id, topic } = event.context.params!
    if (!id) throw createError({ status: 400, message: "Report ID is required.", statusText: "Report ID is required." })
    if (!topic) throw createError({ status: 400, message: "Topic ID is required.", statusText: "Topic ID is required." })

    const body = await readBody<{ message: string }>(event)
    const topicScope = hasRole(auth, "admin") ? undefined : `topic:${topic}`

    return await ReportManager.rejectAppeal({ reportId: id, actorId: auth.id, topicId: topicScope, message: body?.message })
})