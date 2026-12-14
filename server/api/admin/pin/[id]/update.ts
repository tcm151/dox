import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const id = requireParameter(event, "id")
    const { active } = await readBody<{ active: boolean }>(event)

    return await ContentManager.setApplicationPinActive(id, active)
})