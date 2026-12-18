import type { UpdateUserSettingsRequest } from "@@/shared/types/requests"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<UpdateUserSettingsRequest>(event)
    return await UserSettingsManager.update(auth.id, body)
})