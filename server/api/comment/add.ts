import type { CreateCommentRequest } from "@@/shared/types/requests"
import { Validator } from "@@/shared/utils/Validator"
import { CommentManager } from "@@/server/utils/repos/CommentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateCommentRequest>(event)
    new Validator("Comment")
        .optional(body.tags, (v, tags) => {
            v.array(tags, "tags", (v, tag) => {
                v.in(tag, ["nsfw", "spoiler"])
            })
        })
        .confirm()
    if (!body.context) {
        throw httpError(400, "A discussion context is required.")
    }

    return await CommentManager.create(auth, body)
})