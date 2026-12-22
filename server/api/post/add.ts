import type { CreatePostRequest } from "@@/shared/types/requests"
import { PostManager } from "@@/server/utils/repos/PostManager"
import { arrayRule, optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreatePostRequest>(event)

    new RequestValidator("Post")
        .fields(body, {
            title: rules.post.title,
            content: rules.string,
            topics: arrayRule(recordIdRule("topic")),
            tags: optionalRule(rules.content.tags),
            images: optionalRule(arrayRule(rules.record.media)),
            replyTo: optionalRule(recordIdRule("post")),
            requiredTier: optionalRule(recordIdRule("subscriptionTier")),
            publicExcerpt: optionalRule(rules.string),
            previewImage: optionalRule(rules.record.media),
        })
        .confirm()

    return await PostManager.publish(auth, body)
})