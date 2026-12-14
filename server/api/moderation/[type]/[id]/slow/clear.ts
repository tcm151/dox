import { ModerationManager } from "@@/server/utils/repos/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const type = requireParameter(event, "type")
    const id = requireParameter(event, "id")

    return await ModerationManager.clearSlowMode(`${type}:${id}`, auth.id)
})