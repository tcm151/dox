import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const id = requireParameter(event, "id")

    new RequestValidator("Thread", body)
        .keys(body, ["content"])
        .match(body.content, rules.thread.content, "content")
        .confirm()

    return await ThreadManager.edit(`thread:${id}`, auth.id, body.content)
})