import { CommentManager } from "@@/server/utils/repos/CommentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    return await CommentManager.delete(`comment:${id}`, auth.id)
})