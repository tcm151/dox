import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    await SettingsManager.canViewFeed("saved")
    return await FeedManager.delete(auth.id, id)
})
