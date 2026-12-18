import type { CreateCommentRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { CommentManager } from "@@/server/utils/repos/CommentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateCommentRequest>(event)
    new RequestValidator("Comment", body)
        .optional(body.tags, rules.content.tags, "tags")
        .confirm()
    if (!body.context) {
        throw httpError(400, "A discussion context is required.")
    }

    return await CommentManager.create(auth, body)
})