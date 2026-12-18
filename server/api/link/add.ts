import type { CreateLinkRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { arrayRule, optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"
import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateLinkRequest>(event)

    new RequestValidator("Link")
        .fields(body, {
            title: rules.link.title,
            description: optionalRule(rules.link.description),
            url: rules.link.url,
            topics: arrayRule(recordIdRule("topic"), { minLength: 1 }),
            tags: optionalRule(rules.content.tags),
        })
        .confirm()

    return await LinkManager.create(auth, body)
})