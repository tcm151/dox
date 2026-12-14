import { ReportManager } from "@@/server/utils/repos/ReportManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ reason: string }>(event)
    const id = requireParameter(event, "id")

    return await ReportManager.create(`gallery:${id}`, auth.id, body.reason)
})