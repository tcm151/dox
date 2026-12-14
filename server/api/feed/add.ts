import type { SavedFeedInput } from "@@/shared/types/requests"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<SavedFeedInput>(event)
    await SettingsManager.canViewFeed("saved")
    return await FeedManager.create(auth.id, body)
})
