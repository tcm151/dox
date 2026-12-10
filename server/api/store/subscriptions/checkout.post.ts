import { Validator } from "@@/shared/utils/Validator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { SubscriptionPurchaseWorkflow } from "@@/server/utils/payments/SubscriptionPurchaseWorkflow"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canPurchaseMemberships()

    const body = await readBody<{ product: string }>(event)
    new Validator("SubscriptionCheckout")
        .object(body, "body", (v, checkout) => {
            v.keys(checkout, ["product"])
            v.recordId(checkout.product, "product", "product")
        })
        .confirm()

    const config = useRuntimeConfig(event)
    const request = await new SubscriptionPurchaseWorkflow(config.payments.currency)
        .prepareCheckout(user.id, body.product)

    return await PaymentService.fromRuntimeConfig(config)
        .createSubscriptionCheckout(request)
})
