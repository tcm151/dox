import { parseRecordId } from "@@/shared/utils/records"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const body = await readBody<{ checkoutId: string }>(event)
    new Validator("PaymentCheckoutRetry")
        .object(body, "body", (v, retry) => {
            v.keys(retry, ["checkoutId"])
            v.string(retry.checkoutId, "checkoutId")
            v.test(retry.checkoutId, id => parseRecordId(id)?.table === "checkout", "must be a checkout record ID", "checkoutId")
        })
        .confirm()

    return await PaymentService.createPayment(event).retryCheckout(
        auth.id,
        body.checkoutId,
    )
})
