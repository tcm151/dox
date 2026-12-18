import type { Registration } from "@@/shared/types"
import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const body = await readBody<Pick<Registration, "email" | "message">>(event)
    
    return await RegistrationManager.requestAccess(body)
})
