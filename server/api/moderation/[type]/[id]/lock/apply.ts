import { ModerationManager } from "@@/server/utils/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const type = requireParameter(event, "type")
    const id = requireParameter(event, "id")
    const body = await readBody<{ scope: string }>(event)

    return await ModerationManager.lockContent(`${type}:${id}`, auth.id, body.scope)
})