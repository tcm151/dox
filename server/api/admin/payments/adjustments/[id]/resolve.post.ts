import { PaymentAdjustmentManager } from "@@/server/utils/payments/PaymentAdjustmentManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    const { id } = event.context.params!

    const config = useRuntimeConfig()
    await new PaymentAdjustmentManager(config)
        .resolveWithoutDebit(`paymentAdjustment:${id}`, auth.id)
})
