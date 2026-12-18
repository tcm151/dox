import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    const body = await readBody<{ target: string }>(event)

    if (typeof body.target !== "string") {
        throw httpError(400, "A refund target is required.")
    }

    new RequestValidator("PaymentRefund")
        .string(body.target, "target")
        .notEmpty(body.target, "target")
        .confirm()


    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .refund(body.target, admin.id, true)
})
