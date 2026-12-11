import { scheduledTaskManager } from "@@/server/utils/ScheduledTaskManager"
import { ReportManager } from "@@/server/utils/ReportManager"
import { EmailSpool } from "@@/server/utils/EmailSpool"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { getPaymentNow } from "@@/shared/utils/paymentClock"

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
        await scheduledTaskManager.start(manager => {
            manager.add("cleanup-media-trash", "Cleanup Media Trash", emptyTrash, 600_000)
            manager.add("cleanup-old-reports", "Cleanup Old Reports", ReportManager.clean, 600_000)
            manager.add("email-spool", "Email Spool", () => emailSpool.spool(), 600_000)
            manager.add("distribute-tokens", "Distribute Tokens", PaymentService.retryPendingTokenCredits, 600_000)
            manager.add("expire-subscriptions", "Expire Subscriptions", () => PaymentService.cleanupExpiredSubscriptions(
                getPaymentNow(config.public.paymentTestClock),
            ), 600_000)
        })

        health.setStatus("ready")
    }
    catch (error: unknown) {
        health.setStatus("failed")
        health.setFailureReason(error)
        console.error("Application startup failed.", error)
    }
})
