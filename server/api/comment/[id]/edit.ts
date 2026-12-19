import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { CommentManager } from "@@/server/utils/repos/CommentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const id = requireParameter(event, "id")

    new RequestValidator("Comment", body)
        .keys(body, ["content"])
        .string(body.content, "content")
        .confirm()

    return await CommentManager.edit(`comment:${id}`, auth.id, body.content)
})