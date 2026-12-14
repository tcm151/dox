import { PaymentHistoryManager } from "@@/server/utils/payments/PaymentHistoryManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await PaymentHistoryManager.list()
})
