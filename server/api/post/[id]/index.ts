import { PostManager } from "@@/server/utils/repos/PostManager"
import { authenticateOptionalRequest } from "@@/server/utils/auth"

export default defineEventHandler(async (event) => {
    const query = getQuery<{ sortBy: string }>(event)
    const id = requireParameter(event, "id")

    const viewer = await authenticateOptionalRequest(event)
    const post = await PostManager.getDetails(`post:${id}`, viewer, event)

    post.comments = sortList(post.comments, query.sortBy)
    return post
})