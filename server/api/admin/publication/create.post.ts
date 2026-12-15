import type { PublicationDraftInput } from "@@/shared/types/requests"
import { PublicationManager } from "@@/server/utils/repos/PublicationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const input = await readBody<PublicationDraftInput>(event)
    return await new PublicationManager().create(auth.id, input)
})
