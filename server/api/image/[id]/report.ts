import { ReportManager } from "@@/server/utils/repos/ReportManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ reason: string }>(event)
    const id = requireParameter(event, "id")

    new RequestValidator("ImageReport", body)
        .keys(body, ["reason"])
        .string(body.reason, "reason")
        .confirm()

    return await ReportManager.create(`media:${id}`, auth.id, body.reason)
})