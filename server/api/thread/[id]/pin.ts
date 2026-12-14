import type { Pin } from "@@/shared/types"
import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    
    const id = requireParameter(event, "id")

    return await ContentManager.pin(`thread:${id}`, auth.id)
})