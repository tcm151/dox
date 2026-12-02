import { SettingsManager } from "@@/server/utils/SettingsManager"

export default defineEventHandler(async (event) => {
    const viewer = await authenticateRequest(event)
    const id = event.context.params!.id!

    await SettingsManager.canViewFeed("saved")
    return await FeedManager.unfollow(viewer, id)
})
