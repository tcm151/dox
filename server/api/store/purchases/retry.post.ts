import { Validator } from "@@/shared/utils/Validator"
import { CheckoutManager } from "@@/server/utils/payments/CheckoutManager"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")

    const body = await readBody<{ checkoutId: string }>(event)
    new Validator("StorePurchaseRetry")
        .object(body, "body", (v, retry) => {
            v.keys(retry, ["checkoutId"])
            v.recordId(retry.checkoutId, "checkoutId", "checkout")
        })
        .confirm()

    const checkout = await new CheckoutManager()
        .getUserCheckout(user.id, body.checkoutId)

    if (checkout.mode !== "payment") {
        throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
    }

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .retryCheckout(user.id, body.checkoutId, "payment")
})
