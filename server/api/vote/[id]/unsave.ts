import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    return await ContentManager.unsave(id!, user.id)
})