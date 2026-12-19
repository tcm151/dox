import type { CreateThreadRequest } from "@@/shared/types/requests"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { arrayRule, optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const thread = await readBody<CreateThreadRequest>(event)

    new RequestValidator("Thread")
        .fields(thread, {
            content: rules.thread.content,
            topics: arrayRule(recordIdRule("topic")),
            tags: optionalRule(rules.content.tags),
            images: optionalRule(arrayRule(rules.record.media)),
        })
        .confirm()

    return await ThreadManager.publish(auth, thread)
})