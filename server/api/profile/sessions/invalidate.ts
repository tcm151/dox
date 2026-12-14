import { SessionManager } from "@@/server/utils/repos/SessionManager"

export default defineEventHandler(async (event) => {
    await authenticateRequest(event)

    const session = getBearerSession(event)
    await SessionManager.invalidateSessions(session.account, session.id)

    return { success: true }
})