import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")

    const id = requireParameter(event, "id")
    const checkoutId = `checkout:${id}`
    new RequestValidator("StorePurchaseExpire")
        .recordId(checkoutId, "checkoutId", "checkout")
        .confirm()

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .expireCheckoutForUser(user.id, checkoutId)
})
