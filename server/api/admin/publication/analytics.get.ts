import { PublicationManager } from "@@/server/utils/repos/PublicationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    setResponseHeader(event, "Cache-Control", "private, no-store")

    return await new PublicationManager()
        .getAnalytics()
})
