import { SettingsManager } from "@@/server/utils/SettingsManager"

export default defineEventHandler(async (event) => {
    const viewer = await authenticateOptionalRequest(event)
    const id = event.context.params!.id!

    await SettingsManager.canViewFeed("saved")
    return await FeedManager.items(viewer, id, event)
})
