import { scheduledTaskManager } from "@@/server/utils/ScheduledTaskManager"
import { ReportManager } from "@@/server/utils/ReportManager"
import { EmailSpool } from "@@/server/utils/EmailSpool"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { ProductPurchaseWorkflow } from "@@/server/utils/payments/ProductPurchaseWorkflow"
import { SubscriptionService } from "@@/server/utils/payments/SubscriptionService"

export default defineNitroPlugin(async () => {
    const health = useHealth()

    try {
        health.setStatus("starting")
        const config = useRuntimeConfig()

        await runMigrations()
        await setupDefaultAccount(config.surreal.admin)

        const emailSpool = new EmailSpool(SettingsManager)
        const subscriptionService = new SubscriptionService("stripe")
        const productPurchaseWorkflow = new ProductPurchaseWorkflow("stripe")

        await scheduledTaskManager.start(manager => {
            manager.add(emptyTrash, 600_000)
            manager.add(ReportManager.clean, 600_000)
            manager.add(() => emailSpool.spool(), 600_000)
            manager.add(() => productPurchaseWorkflow.retryPending(), 600_000)
            manager.add(() => subscriptionService.cleanupExpired(), 600_000)
        })

        health.setStatus("ready")
    }
    catch (error: unknown) {
        health.setStatus("failed")
        health.setFailureReason(error)
        console.error("Application startup failed.", error)
    }
})
