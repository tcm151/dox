import { parseRecordId } from "@@/shared/utils/records"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    const body = await readBody<{ checkoutId: string }>(event)
    new Validator("PaymentCheckoutResume")
        .object(body, "body", (v, resume) => {
            v.keys(resume, ["checkoutId"])
            v.string(resume.checkoutId, "checkoutId")
            v.test(resume.checkoutId, id => parseRecordId(id)?.table === "checkout", "must be a checkout record ID", "checkoutId")
        })
        .confirm()

    return await PaymentService.createPayment(event)
        .resumeCheckout(auth.id, body.checkoutId)
})
