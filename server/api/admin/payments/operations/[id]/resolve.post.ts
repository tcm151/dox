import type { PaymentOperationResolution } from "@@/shared/types/requests"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    const id = requireParameter(event, "id")
    const body = await readBody<{ outcome: PaymentOperationResolution, providerResourceId?: string }>(event)

    new RequestValidator("PaymentOperationResolution")
        .object(body, "body", (v, resolution) => {
            v.keys(resolution, ["outcome", "providerResourceId"])
            v.in(resolution.outcome, "outcome", ["provider_succeeded", "provider_failed", "provider_canceled", "no_action"])
            v.optional(resolution.providerResourceId, (v, resourceId) => {
                v.string(resourceId, "providerResourceId")
                v.notEmpty(resourceId, "providerResourceId")
            })
        })
        .confirm()

    await PaymentService.fromRuntimeConfig(useRuntimeConfig(event))
        .resolveRecovery(`paymentAdjustment:${id}`, admin.id, body.outcome, body.providerResourceId)
})
