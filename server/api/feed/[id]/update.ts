import type { SavedFeedInput } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = event.context.params!.id!
    const body = await readBody<SavedFeedInput>(event)

    return await FeedManager.update(auth.id, id, body)
})
