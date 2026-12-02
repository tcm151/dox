import type { SavedFeedInput } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<SavedFeedInput>(event)

    return await FeedManager.create(auth.id, body)
})
