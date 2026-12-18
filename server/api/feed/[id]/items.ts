import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    const viewer = await authenticateOptionalRequest(event)
    const id = requireParameter(event, "id")

    const settings = await SettingsManager.canViewFeed("saved")
    return await FeedManager.items(viewer, id, event, settings.feeds.hot.window)
})
