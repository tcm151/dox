import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    
    const body = await readBody<{ user: string, role: string }>(event)
    return await UserManager.removeRole(body.user, body.role)
})