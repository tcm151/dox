import { PaymentAdjustmentManager } from "@@/server/utils/payments/PaymentAdjustmentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await new PaymentAdjustmentManager()
        .listReviews()
})
