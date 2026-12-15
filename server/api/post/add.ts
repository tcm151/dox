import type { CreatePostRequest } from "@@/shared/types/requests"
import { PostManager } from "@@/server/utils/repos/PostManager"
import { parseRecordId } from "@@/shared/utils/records"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const post = await readBody<CreatePostRequest>(event)

    new Validator("Post")
        .array(post.topics, "topics", (v, topic) => {
            v.string(topic)
        })
        .optional(post.requiredTier, (v, tier) => {
            v.test(tier, value => typeof value === "string" && parseRecordId(value)?.table === "subscriptionTier", "must be a subscription tier record ID", "requiredTier")
        })
        .optional(post.publicExcerpt, (v, excerpt) => {
            v.string(excerpt, "publicExcerpt")
        })
        .confirm()

    return await PostManager.publish(auth, post)
})