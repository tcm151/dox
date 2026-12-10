import { PaymentRecoveryManager } from "@@/server/utils/payments/PaymentRecoveryManager"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    return await new PaymentRecoveryManager()
        .listReviews()
})
