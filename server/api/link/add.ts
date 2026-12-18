import type { CreateLinkRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { allOf, arrayRule, rules } from "@@/shared/utils/Validator"
import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateLinkRequest>(event)

    new RequestValidator("Link", body)
        .match(body.title, rules.link.title, "title")
        .optional(body.description, rules.link.description, "description")
        .match(body.url, rules.link.url, "url")
        .array(body.topics, "topics", (v, t) => {
            v.string(t)
            v.regex(t, /^topic:[\w-]+$/)
        })
        .notEmpty(body.topics, "topics")
        .optional(body.tags, arrayRule(allOf(rules.string, rules.content.tag)), "tags")
        .confirm()

    return await LinkManager.create(auth, body)
})