import type { AppSettings } from "@@/shared/types"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { ModerationManager } from "@@/server/utils/ModerationManager"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const { id } = event.context.params!
    const settings = await readBody<AppSettings>(event)

    if (settings?.payments?.checkout?.enabled === true && settings.payments.store?.enabled === true) {
        const config = useRuntimeConfig(event)
        PaymentService.assertCheckoutReady(config)
    }

    const previousSettings = await SettingsManager.get(id)
    const updatedSettings = await SettingsManager.update(`appSettings:${id}`, settings)
    if (previousSettings.moderation.threshold !== updatedSettings.moderation.threshold) {
        await ModerationManager.reviewApprovals(updatedSettings.moderation.threshold)
    }
    return updatedSettings
})