import type { AppSettings } from "@@/shared/types"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { ModerationManager } from "@@/server/utils/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const { id } = event.context.params!
    const settings = await readBody<AppSettings>(event)

    const previousSettings = await SettingsManager.get(id)
    const updatedSettings = await SettingsManager.update(`appSettings:${id}`, settings)
    if (previousSettings.moderation.threshold !== updatedSettings.moderation.threshold) {
        await ModerationManager.reviewApprovals(updatedSettings.moderation.threshold)
    }
    return updatedSettings
})