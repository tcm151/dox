import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const id = requireParameter(event, "id")
    return await RegistrationManager.approveRequest(id!, auth.id)
})
