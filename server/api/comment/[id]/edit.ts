import { Validator } from "@@/shared/utils/Validator"
import { CommentManager } from "@@/server/utils/repos/CommentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const id = requireParameter(event, "id")

    new Validator("Comment")
        .string(body.content, "content")
        .confirm()

    return await CommentManager.edit(`comment:${id}`, auth.id, body.content)
})