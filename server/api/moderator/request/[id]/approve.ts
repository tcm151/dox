import { ModerationManager } from "@@/server/utils/repos/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const id = requireParameter(event, "id")

    return await ModerationManager.approveRequest(`moderationRequest:${id}`, auth.id)
})