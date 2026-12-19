import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])

    const type = requireParameter(event, "type")
    const id = requireParameter(event, "id")
    const body = await readBody<{ interval: number }>(event)

    new RequestValidator("ModerationSlowMode", body)
        .keys(body, ["interval"])
        .integer(body.interval, "interval", { min: 1 })
        .confirm()

    return await ModerationManager.setSlowMode(`${type}:${id}`, auth.id, body.interval)
})