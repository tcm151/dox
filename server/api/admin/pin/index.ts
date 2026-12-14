import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await ContentManager.listApplicationPins()
})