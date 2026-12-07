import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const body = await readBody<{ mode: "payment" | "subscription" }>(event)
    new Validator("PaymentCheckout")
        .object(body, "body", (v, checkout) => {
            v.keys(checkout, ["mode"])
            v.in(checkout.mode, "mode", ["payment", "subscription"])
        })
        .confirm()

    const payments = PaymentService.createPayment(event)

    return await payments.startCheckout(auth.id, body.mode)
})
