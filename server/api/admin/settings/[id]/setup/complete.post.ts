import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const id = requireParameter(event, "id")
    return await SettingsManager.completeSetup(`appSettings:${id}`)
})
