import type { CreateCommentRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"
import { CommentManager } from "@@/server/utils/repos/CommentManager"

const discussionTables = ["post", "link", "gallery", "recording"] as const

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateCommentRequest>(event)

    new RequestValidator("Comment")
        .fields(body, {
            context: recordIdRule(discussionTables),
            replyTo: recordIdRule([...discussionTables, "comment"]),
            content: rules.string,
            tags: optionalRule(rules.content.tags),
        })
        .confirm()

    return await CommentManager.create(auth, body)
})