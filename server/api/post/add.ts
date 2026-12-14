import type { CreatePostRequest } from "@@/shared/types/requests"
import { PostManager } from "@@/server/utils/repos/PostManager"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const post = await readBody<CreatePostRequest>(event)

    new Validator("Post")
        .array(post.topics, "topics", (v, topic) => {
            v.string(topic)
        })
        .confirm()

    return await PostManager.publish(auth, post)
})