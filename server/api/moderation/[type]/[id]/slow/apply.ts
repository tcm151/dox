import { ModerationManager } from "@@/server/utils/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const { type, id } = event.context.params!
    if (!type || !id) throw createError({ status: 400, message: "A moderation target is required.", statusText: "A moderation target is required." })
    const body = await readBody<{ interval: number }>(event)

    return await ModerationManager.setSlowMode(`${type}:${id}`, auth.id, body.interval)
})