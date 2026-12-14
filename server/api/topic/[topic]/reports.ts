export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const topic = requireParameter(event, "topic")

    return await ReportManager.listForTopic(`topic:${topic}`, auth.id)
})