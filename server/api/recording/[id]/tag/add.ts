import { ModerationManager } from "@@/server/utils/repos/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["admin", "moderator"])

    const id = requireParameter(event, "id")
    const body = await readBody<{ tag: string }>(event)

    return await ModerationManager.addContentTag(`recording:${id}`, auth.id, body.tag)
})
