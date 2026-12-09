import type { ScheduledTaskRun } from "@@/shared/types"
import { scheduledTaskManager } from "@@/server/utils/ScheduledTaskManager"

export default defineEventHandler(async (event): Promise<ScheduledTaskRun> => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const id = getRouterParam(event, "id")
    if (!id) {
        throw createError({ statusCode: 400, statusMessage: "Scheduled task ID is required." })
    }

    const run = await scheduledTaskManager.runNow(id, {
        id: auth.id,
        name: auth.name,
    })
    if (!run) {
        throw createError({ statusCode: 404, statusMessage: "Scheduled task not found." })
    }

    return run
})
