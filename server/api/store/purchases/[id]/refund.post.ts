import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const config = useRuntimeConfig(event)

    return await PaymentService.fromRuntimeConfig(config)
        .refund(`checkout:${id}`, user.id)
})
