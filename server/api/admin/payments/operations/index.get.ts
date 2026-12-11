import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    return await PaymentService.fromRuntimeConfig(useRuntimeConfig(event))
        .listPaymentOperationsUnderReview()
})
