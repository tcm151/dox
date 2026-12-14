import type { Thread } from "@@/shared/types"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const thread = await readBody<Pick<Thread, "content" | "tags">>(event)

    return await ThreadManager.reply(auth, `thread:${id}`, thread)
})