import { scheduledTaskService } from "@@/server/utils/ScheduledTaskService"
import { ReportManager } from "@@/server/utils/ReportManager"
import { EmailSpool } from "@@/server/utils/EmailSpool"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineNitroPlugin(async (nitroApp) => {
    const health = useHealth()

    try {
        health.setStatus("starting")
        const config = useRuntimeConfig()

        nitroApp.hooks.hook("request", (event) => {
            useRuntimeConfig(event).payments.currency = PaymentService.normalizePaymentCurrency(config.payments.currency)
        })

        await runMigrations()
        if (config.payments.provider.trim()) {
            await PaymentService.ensureProviderConfigured(config)
        }
        await setupDefaultAccount(config.surreal.admin)

        const emailSpool = new EmailSpool(SettingsManager)
        await scheduledTaskService.start(async service => {
            await service.add("email-spool", () => emailSpool.spool())
            await service.add("cleanup-media-trash", emptyTrash)
            await service.add("cleanup-old-reports", ReportManager.clean)
            await service.add("distribute-tokens", PaymentService.retryPendingTokenCredits)
            await service.add("expire-subscriptions", () => PaymentService.cleanupExpiredSubscriptions())
        })

        health.setStatus("ready")
    }
    catch (error: unknown) {
        health.setStatus("failed")
        health.setFailureReason(error)
        console.error("Application startup failed.", error)
    }
})
