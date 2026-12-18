import type { ReplyToThreadRequest } from "@@/shared/types/requests"
import { optionalRule, rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<ReplyToThreadRequest>(event)

    new RequestValidator("ThreadReply")
        .fields(body, {
            content: rules.thread.content,
            tags: optionalRule(rules.content.tags),
        })
        .confirm()

    return await ThreadManager.reply(auth, `thread:${id}`, body)
})