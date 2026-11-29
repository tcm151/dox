import { RegistrationManager } from "@@/server/utils/RegistrationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const { id } = event.context.params!
    return await RegistrationManager.approveRequest(id!, auth.id)
})
