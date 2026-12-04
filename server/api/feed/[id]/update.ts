import type { SavedFeedInput } from "@@/shared/types/requests"
import { SettingsManager } from "@@/server/utils/SettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = event.context.params!.id!
    const body = await readBody<SavedFeedInput>(event)
    await SettingsManager.canViewFeed("saved")
    return await FeedManager.update(auth.id, id, body)
})
