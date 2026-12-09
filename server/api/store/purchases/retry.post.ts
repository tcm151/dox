import { Validator } from "@@/shared/utils/Validator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { ProductPurchaseWorkflow } from "@@/server/utils/payments/ProductPurchaseWorkflow"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canCheckout()

    const body = await readBody<{ checkoutId: string }>(event)
    new Validator("StorePurchaseRetry")
        .object(body, "body", (v, retry) => {
            v.keys(retry, ["checkoutId"])
            v.recordId(retry.checkoutId, "checkoutId", "checkout")
        })
        .confirm()

    const config = useRuntimeConfig(event)
    const request = await new ProductPurchaseWorkflow(config)
        .prepareRetryCheckout(user.id, body.checkoutId)

    const checkout = await new PaymentService(config)
        .createProductCheckout(request)

    return {
        status: "redirect",
        mode: "payment",
        url: checkout.url,
    }
})
