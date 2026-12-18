import type { CreatePostRequest } from "@@/shared/types/requests"
import { PostManager } from "@@/server/utils/repos/PostManager"
import { parseRecordId } from "@@/shared/utils/records"
import { rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreatePostRequest>(event)

    new RequestValidator("Post", body)
        .match(body.title, rules.post.title, "title")
        .array(body.topics, "topics", rules.string)
        .optional(body.requiredTier, (v, tier) => {
            v.test(tier, value => typeof value === "string" && parseRecordId(value)?.table === "subscriptionTier", "must be a subscription tier record ID")
        }, "requiredTier")
        .optional(body.publicExcerpt, rules.string, "publicExcerpt")
        .confirm()

    return await PostManager.publish(auth, body)
})