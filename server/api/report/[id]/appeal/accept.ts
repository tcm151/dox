import { ReportManager } from "@@/server/utils/repos/ReportManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const id = requireParameter(event, "id")
    const body = await readBody<{ message: string }>(event)

    new RequestValidator("ReportAppealAccept", body)
        .keys(body, ["message"])
        .string(body.message, "message")
        .confirm()

    return await ReportManager.acceptAppeal({ reportId: id, actorId: auth.id, message: body.message })
})