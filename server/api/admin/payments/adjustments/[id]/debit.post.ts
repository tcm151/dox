import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")
    const id = requireParameter(event, "id")

    const config = useRuntimeConfig(event)
    await PaymentService.fromRuntimeConfig(config)
        .debitProviderAdjustmentTokenCredit(`paymentAdjustment:${id}`, auth.id)
})
