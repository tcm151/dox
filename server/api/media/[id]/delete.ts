import { MediaManager } from "@@/server/utils/repos/MediaManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    await MediaManager.delete(id, auth.id)
    return true
})
