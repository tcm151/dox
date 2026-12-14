import { ReportManager } from "@@/server/utils/repos/ReportManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const id = requireParameter(event, "id")
    const body = await readBody<{ message: string }>(event)

    return await ReportManager.acceptAppeal({ reportId: id, actorId: auth.id, message: body?.message })
})