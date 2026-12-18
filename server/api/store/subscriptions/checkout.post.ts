import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canPurchaseMemberships()

    const body = await readBody<{ product: string }>(event)
    new RequestValidator("SubscriptionCheckout", body)
        .keys(body, ["product"])
        .recordId(body.product, "product", "product")
        .confirm()

    const config = useRuntimeConfig(event)
    return await PaymentService.fromCheckoutRuntimeConfig(config)
        .createMembershipCheckout(user.id, body.product)
})
