import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canPurchaseMemberships()

    const body = await readBody<{ product: string }>(event)
    new RequestValidator("SubscriptionCheckout")
        .object(body, "body", (v, checkout) => {
            v.keys(checkout, ["product"])
            v.recordId(checkout.product, "product", "product")
        })
        .confirm()

    const config = useRuntimeConfig(event)
    return await PaymentService.fromCheckoutRuntimeConfig(config)
        .createMembershipCheckout(user.id, body.product)
})
