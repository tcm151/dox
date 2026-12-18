import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["admin", "moderator"])

    const id = requireParameter(event, "id")
    const body = await readBody<{ tag: string }>(event)

    new RequestValidator("ContentTag", body)
        .keys(body, ["tag"])
        .match(body.tag, rules.content.tag, "tag")
        .confirm()

    return await ModerationManager.addContentTag(`recording:${id}`, auth.id, body.tag)
})
