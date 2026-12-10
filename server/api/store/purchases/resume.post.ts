import { Validator } from "@@/shared/utils/Validator"
import { CheckoutManager } from "@@/server/utils/payments/CheckoutManager"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")

    const body = await readBody<{ checkoutId: string }>(event)
    new Validator("StorePurchaseResume")
        .object(body, "body", (v, resume) => {
            v.keys(resume, ["checkoutId"])
            v.recordId(resume.checkoutId, "checkoutId", "checkout")
        })
        .confirm()

    const checkout = await new CheckoutManager()
        .getUserCheckout(user.id, body.checkoutId)

    if (checkout.mode !== "payment") {
        throw createError({ statusCode: 404, statusMessage: "Checkout not found." })
    }

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .resumeCheckoutForUser(user.id, body.checkoutId, "payment")
})
