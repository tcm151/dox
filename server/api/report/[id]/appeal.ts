import { ReportManager } from "@@/server/utils/repos/ReportManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<{ reason: string }>(event)

    new RequestValidator("ReportAppeal", body)
        .keys(body, ["reason"])
        .string(body.reason, "reason")
        .confirm()

    return await ReportManager.submitAppeal({ reportId: id, ownerId: auth.id, reason: body.reason })
})