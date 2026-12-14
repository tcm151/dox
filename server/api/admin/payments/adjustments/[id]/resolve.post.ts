import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    const id = requireParameter(event, "id")

    await PaymentService.fromRuntimeConfig(useRuntimeConfig(event))
        .resolveProviderAdjustmentWithoutDebit(`paymentAdjustment:${id}`, auth.id)
})
