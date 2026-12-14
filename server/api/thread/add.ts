import type { CreateThreadRequest } from "@@/shared/types/requests"
import { ThreadManager } from "@@/server/utils/repos/ThreadManager"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const thread = await readBody<CreateThreadRequest>(event)

    new Validator("Thread")
        .array(thread.topics, "topics", (v, topic) => {
            v.string(topic)
        })
        .optional(thread.images, (v, images) => {
            v.array(images, "images", (v, image) => {
                v.string(image)
            })
        })
        .confirm()

    return await ThreadManager.publish(auth, thread)
})