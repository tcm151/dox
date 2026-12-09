import { PaymentAdjustmentService } from "@@/server/utils/payments/PaymentAdjustmentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const { id } = event.context.params!
    const config = useRuntimeConfig(event)

    return await new PaymentAdjustmentService(config)
        .cancelMembership(`subscription:${id}`, user.id)
})
