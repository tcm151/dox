import type { Thread } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const { id } = event.context.params!

    new Validator("Thread")
        .string(body.content, "content", { minLength: 4, maxLength: 512 })
        .confirm()

    return await new DatabaseQuery()
        .addSql(`
            IF $thread.user = $user {
                RETURN UPDATE $thread SET
                    content = $content,
                    edited = true,
                    timeEdited = time::now();
            }
            ELSE {
                fn::http(403, "You are not the author of this thread.");
            }
        `)
        .addRecord("thread", `thread:${id}`)
        .addRecord("user", auth.id)
        .addParameter("content", body.content)
        .queryOne<Thread>()
})