import type { QuoteThreadRequest } from "@@/shared/types/requests"
import { arrayRule, optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    const id = requireParameter(event, "id")
    const body = await readBody<QuoteThreadRequest>(event)

    new RequestValidator("ThreadQuote")
        .fields(body, {
            content: rules.thread.content,
            tags: optionalRule(rules.content.tags),
            topics: optionalRule(arrayRule(recordIdRule("topic"))),
        })
        .confirm()

    return await ThreadManager.quote(auth, `thread:${id}`, body)
})