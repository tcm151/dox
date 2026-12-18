import type { CreateThreadRequest } from "@@/shared/types/requests"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { arrayRule, rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const thread = await readBody<CreateThreadRequest>(event)

    new RequestValidator("Thread", thread)
        .array(thread.topics, "topics", rules.string)
        .optional(thread.images, arrayRule(rules.string), "images")
        .confirm()

    return await ThreadManager.publish(auth, thread)
})