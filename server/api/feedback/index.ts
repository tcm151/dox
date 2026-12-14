import { FeedbackManager } from "@@/server/utils/repos/FeedbackManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["admin", "developer"])

    return await FeedbackManager.list()
})