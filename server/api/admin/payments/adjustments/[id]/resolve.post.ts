import { PaymentAdjustmentManager } from "@@/server/utils/payments/PaymentAdjustmentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    const { id } = event.context.params!

    await new PaymentAdjustmentManager()
        .resolveWithoutDebit(`paymentAdjustment:${id}`, auth.id)
})
