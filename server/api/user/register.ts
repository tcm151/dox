import type { RegisterRequest } from "@@/shared/types/requests"
import { cookie } from "@@/server/utils/cookie"
import { RegistrationManager } from "@@/server/utils/repos/RegistrationManager"

export default defineEventHandler(async (event) => {
    const request = await readBody<RegisterRequest>(event)
    const token = await RegistrationManager.register(request)
    await cookie.setToken(event, token)
    return token
})
