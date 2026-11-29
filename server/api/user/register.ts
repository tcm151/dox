import type { RegisterRequest } from "@@/server/utils/RegistrationManager"
import { RegistrationManager } from "@@/server/utils/RegistrationManager"

export default defineEventHandler(async (event) => {
    const request = await readBody<RegisterRequest>(event)
    return await RegistrationManager.register(request)
})
