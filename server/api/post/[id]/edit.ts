import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { PostManager } from "@@/server/utils/repos/PostManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const id = requireParameter(event, "id")

    new RequestValidator("Post", body)
        .keys(body, ["content"])
        .string(body.content, "content")
        .confirm()

    return await PostManager.edit(`post:${id}`, auth.id, body.content)
})