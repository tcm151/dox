import { ContentManager } from "@@/server/utils/repos/ContentManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const id = requireParameter(event, "id")
    const body = await readBody<{ active: boolean }>(event)

    new RequestValidator("ApplicationPin", body)
        .keys(body, ["active"])
        .boolean(body.active, "active")
        .confirm()

    return await ContentManager.setApplicationPinActive(id, body.active)
})