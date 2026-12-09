import { PaymentAdjustmentManager } from "@@/server/utils/payments/PaymentAdjustmentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const config = useRuntimeConfig()
    return await new PaymentAdjustmentManager(config)
        .listReviews()
})
