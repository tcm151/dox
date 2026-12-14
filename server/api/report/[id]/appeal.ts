import { ReportManager } from "@@/server/utils/repos/ReportManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<{ reason: string }>(event)
    return await ReportManager.submitAppeal({ reportId: id, ownerId: auth.id, reason: body?.reason })
})