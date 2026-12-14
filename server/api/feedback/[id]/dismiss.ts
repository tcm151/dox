import { FeedbackManager } from "@@/server/utils/repos/FeedbackManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["admin", "developer"])

    const id = requireParameter(event, "id")

    return await FeedbackManager.dismiss(`feedback:${id}`)
})