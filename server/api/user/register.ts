import type { RegisterRequest } from "@@/shared/types/requests"
import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const request = await readBody<RegisterRequest>(event)
    return await RegistrationManager.register(request)
})
