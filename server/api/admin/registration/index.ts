import { RegistrationManager } from "@@/server/utils/RegistrationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await RegistrationManager.list()
})
