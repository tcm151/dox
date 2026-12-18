import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<{ description: string }>(event)

    new RequestValidator("Link", body)
        .keys(body, ["description"])
        .match(body.description, rules.link.description, "description")
        .confirm()

    return await LinkManager.editDescription(`link:${id}`, auth.id, body.description)
})