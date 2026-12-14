import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    const id = requireParameter(event, "id")

    await ThreadManager.delete(`thread:${id}`, auth.id)

    return true
})