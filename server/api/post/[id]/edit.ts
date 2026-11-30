import type { Post } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ content: string }>(event)
    const { id } = event.context.params!

    new Validator("Post")
        .string(body.content, "content")
        .confirm()

    return await new DatabaseQuery()
        .addSql(`
            IF $post.user = $user {
                RETURN UPDATE $post SET
                    content = $content,
                    edited = true,
                    timeEdited = time::now();
            }
            ELSE {
                fn::http(403, "You are not the author of this post.");
            }
        `)
        .addRecord("post", `post:${id}`)
        .addRecord("user", auth.id)
        .addParameter("content", body.content)
        .queryOne<Pick<Post, "content" | "edited" | "timeEdited">>()
})