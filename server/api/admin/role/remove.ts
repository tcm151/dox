import { UserManager } from "@@/server/utils/repos/UserManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import type { Role } from "@@/shared/types"
import { recordIdRule, rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    
    const body = await readBody<{ user: string, role: Role }>(event)

    new RequestValidator("UserRole")
        .fields(body, {
            user: recordIdRule("user"),
            role: rules.user.role,
        })
        .confirm()

    return await UserManager.removeRole(body.user, body.role)
})