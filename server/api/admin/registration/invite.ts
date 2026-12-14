import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    const body = await readBody<{ email: string }>(event)

    return await RegistrationManager.issueInvite(body.email, auth.id)
})
