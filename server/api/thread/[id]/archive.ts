import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    
    const id = requireParameter(event, "id")

    await ContentManager.archive(`thread:${id}`)

    return true
})