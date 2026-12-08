import { Validator } from "@@/shared/utils/Validator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { SubscriptionPurchaseWorkflow } from "@@/server/utils/payments/SubscriptionPurchaseWorkflow"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canCheckout()

    const body = await readBody<{ product: string }>(event)
    new Validator("SubscriptionCheckout")
        .object(body, "body", (v, checkout) => {
            v.keys(checkout, ["product"])
            v.recordId(checkout.product, "product", "product")
        })
        .confirm()

    const request = await SubscriptionPurchaseWorkflow.prepareCheckout(user.id, body.product)

    return await new PaymentService(event)
        .createCheckout(request)
})
