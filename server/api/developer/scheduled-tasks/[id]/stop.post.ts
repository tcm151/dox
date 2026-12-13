import { scheduledTaskService } from "@@/server/utils/ScheduledTaskService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const id = getRouterParam(event, "id")
    if (!id) {
        throw createError({ statusCode: 400, statusMessage: "Scheduled task ID is required." })
    }

    return await scheduledTaskService.stopTask(id, auth)
})
