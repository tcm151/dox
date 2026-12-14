import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewFeed("saved")
    return await FeedManager.discover(event)
})
