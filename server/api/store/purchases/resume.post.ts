import { Validator } from "@@/shared/utils/Validator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canCheckout()

    const body = await readBody<{ checkoutId: string }>(event)
    new Validator("StorePurchaseResume")
        .object(body, "body", (v, resume) => {
            v.keys(resume, ["checkoutId"])
            v.recordId(resume.checkoutId, "checkoutId", "checkout")
        })
        .confirm()

    const config = useRuntimeConfig(event)
    return await new PaymentService(config)
        .resumeCheckoutForUser(user.id, body.checkoutId, "payment")
})
