import { PostManager } from "@@/server/utils/repos/PostManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    const id = requireParameter(event, "id")

    return await PostManager.delete(`post:${id}`, auth.id)
})