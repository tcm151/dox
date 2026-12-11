import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .listProviderAdjustmentReviews()
})
