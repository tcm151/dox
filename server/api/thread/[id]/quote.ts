import type { Thread } from "@@/shared/types"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    const id = requireParameter(event, "id")
    const thread = await readBody<Thread>(event)

    return await ThreadManager.quote(auth, `thread:${id}`, thread)
})