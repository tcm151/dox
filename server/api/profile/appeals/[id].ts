import { ReportManager } from "@@/server/utils/repos/ReportManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    return await ReportManager.getOwnerAppeal(id, auth.id)
})