import { PostManager } from "@@/server/utils/repos/PostManager"

export default defineEventHandler(async (event) => {
    const query = getQuery<{ sortBy: string }>(event)
    const id = requireParameter(event, "id")

    const post = await PostManager.getDetails(`post:${id}`)

    post.comments = sortList(post.comments, query.sortBy)
    return post
})