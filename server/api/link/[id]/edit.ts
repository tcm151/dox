import { Validator } from "@@/shared/utils/Validator"
import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<{ description: string }>(event)

    new Validator("Link")
        .string(body.description, "description", { maxLength: 256 })
        .confirm()

    return await LinkManager.editDescription(`link:${id}`, auth.id, body.description)
})