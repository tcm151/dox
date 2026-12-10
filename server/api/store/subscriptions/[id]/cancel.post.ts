import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const { id } = event.context.params!
    const config = useRuntimeConfig(event)

    return await PaymentService.fromRuntimeConfig(config)
        .cancelMembership(`subscription:${id}`, user.id)
})
