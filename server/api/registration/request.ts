import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ email: string, message?: string }>(event)
    
    return await RegistrationManager.requestAccess(body.email, body.message)
})
