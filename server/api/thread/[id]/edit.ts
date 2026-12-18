import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const id = requireParameter(event, "id")

    new RequestValidator("Thread", body)
        .string(body.content, "content", { minLength: 4, maxLength: 512 })
        .confirm()

    return await ThreadManager.edit(`thread:${id}`, auth.id, body.content)
})