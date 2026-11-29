import { RegistrationManager } from "@@/server/utils/RegistrationManager"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ registration?: string }>(event)

    return await RegistrationManager.validateInvitation(body?.registration ?? "")
})
