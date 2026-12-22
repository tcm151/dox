import type { PublicationUpdateInput } from "@@/shared/types/requests"
import { PublicationManager } from "@@/server/utils/repos/PublicationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const input = await readBody<PublicationUpdateInput>(event)
    return await new PublicationManager().update(input)
})
