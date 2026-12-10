import type { PaymentOperationResolution } from "@@/shared/types/payments"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    const { id } = event.context.params!
    const body = await readBody<{ outcome: PaymentOperationResolution, providerResourceId?: string }>(event)

    new Validator("PaymentOperationResolution")
        .object(body, "body", (v, resolution) => {
            v.keys(resolution, ["outcome", "providerResourceId"])
            v.in(resolution.outcome, "outcome", ["provider_succeeded", "provider_failed", "provider_canceled", "no_action"])
            v.optional(resolution.providerResourceId, (v, resourceId) => {
                v.string(resourceId, "providerResourceId")
                v.notEmpty(resourceId, "providerResourceId")
            })
        })
        .confirm()

    const config = useRuntimeConfig(event)
    await PaymentService.resolveRecovery( config.payments.currency, `paymentAdjustment:${id}`, admin.id, body.outcome, body.providerResourceId)
})
