import { PaymentManager } from "@@/server/utils/payments/PaymentManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)

    const config = useRuntimeConfig(event)
    const checkouts = await new PaymentManager(config)
        .getCheckoutsForUser(user.id)

    return checkouts.filter(checkout => checkout.items.some(item => item.product))
})
