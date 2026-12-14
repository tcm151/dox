import { ModerationManager } from "@@/server/utils/repos/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await ModerationManager.listRecentLogs()
})
