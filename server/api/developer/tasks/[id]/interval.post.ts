import { rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { scheduledTaskService } from "@@/server/utils/repos/ScheduledTaskService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const id = requireParameter(event, "id")
    const body = await readBody<{ intervalMinutes: number }>(event)

    new RequestValidator("ScheduledTaskInterval", body)
        .keys(body, ["intervalMinutes"])
        .match(body.intervalMinutes, rules.scheduledTask.intervalMinutes, "intervalMinutes")
        .confirm()

    return await scheduledTaskService.updateInterval(id, body.intervalMinutes, auth)
})
