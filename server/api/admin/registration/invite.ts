import type { Registration } from "@@/shared/types"
import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    const body = await readBody<Pick<Registration, "email">>(event)

    return await RegistrationManager.issueInvite(body, auth.id)
})
