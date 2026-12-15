import { PublicationManager } from "@@/server/utils/repos/PublicationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await new PublicationManager().get()
})
