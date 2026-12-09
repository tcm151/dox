import { scheduledTaskManager } from "@@/server/utils/ScheduledTaskManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    return scheduledTaskManager.getTasks()
})
