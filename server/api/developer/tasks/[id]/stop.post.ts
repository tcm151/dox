import { scheduledTaskService } from "@@/server/utils/repos/ScheduledTaskService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const id = requireParameter(event, "id")
    return await scheduledTaskService.stopTask(id, auth)
})
