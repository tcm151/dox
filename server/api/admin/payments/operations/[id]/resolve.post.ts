import type { PaymentOperationResolution } from "@@/shared/types/requests"
import { allOf, choiceRule, optionalRule, rules } from "@@/shared/utils/Validator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    const id = requireParameter(event, "id")
    const body = await readBody<{ outcome: PaymentOperationResolution, providerResourceId?: string }>(event)

    new RequestValidator("PaymentOperationResolution")
        .fields(body, {
            outcome: choiceRule(["provider_succeeded", "provider_failed", "provider_canceled", "no_action"]),
            providerResourceId: optionalRule(allOf(rules.string, rules.notEmpty)),
        })
        .confirm()

    await PaymentService.fromRuntimeConfig(useRuntimeConfig(event))
        .resolveRecovery(`paymentAdjustment:${id}`, admin.id, body.outcome, body.providerResourceId)
})
