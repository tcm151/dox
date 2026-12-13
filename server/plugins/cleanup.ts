import { scheduledTaskService } from "@@/server/utils/ScheduledTaskService"
import { DatabaseQuery } from "@@/server/utils/DatabaseQuery"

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