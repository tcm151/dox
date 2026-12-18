import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const type = requireParameter(event, "type")
    const id = requireParameter(event, "id")
    const body = await readBody<{ scope: "item" }>(event)

    new RequestValidator("ModerationLock", body)
        .keys(body, ["scope"])
        .in(body.scope, "scope", ["item"])
        .confirm()

    return await ModerationManager.lockContent(`${type}:${id}`, auth.id, body.scope)
})