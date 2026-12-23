import { scheduledTaskService } from "@@/server/utils/repos/ScheduledTaskService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    return scheduledTaskService.getTasks()
})
