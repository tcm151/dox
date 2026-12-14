import { scheduledTaskService } from "@@/server/utils/repos/ScheduledTaskService"
import { DatabaseQuery } from "@@/server/utils/repos/DatabaseQuery"

export default defineNitroPlugin((nitroApp) => {
    nitroApp.hooks.hook('close', async () => {
        try {
            await scheduledTaskService.stop()
        }
        finally {
            await DatabaseQuery.shutdown()
            console.log("Closed connection to database.")
        }
    })
})