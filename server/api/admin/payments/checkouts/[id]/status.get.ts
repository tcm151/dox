import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const id = requireParameter(event, "id")
    return await PaymentService.fromRuntimeConfig(useRuntimeConfig(event))
        .getCheckoutDiagnostic(`checkout:${id}`)
})
