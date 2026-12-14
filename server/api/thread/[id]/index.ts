import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")

    return await ThreadManager.getDetails(`thread:${id}`)
})