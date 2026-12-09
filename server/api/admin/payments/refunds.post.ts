import { createError } from "h3"
import { PaymentAdjustmentService } from "@@/server/utils/payments/PaymentAdjustmentService"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const admin = await authenticateRequest(event)
    requireRole(admin, "admin")
    const body = await readBody<{ target: string }>(event)

    if (typeof body.target !== "string") {
        throw createError({ statusCode: 400, statusMessage: "A refund target is required." })
    }

    new Validator("PaymentRefund")
        .string(body.target, "target")
        .notEmpty(body.target, "target")
        .confirm()


    const config = useRuntimeConfig(event)
    return await new PaymentAdjustmentService(config)
        .refund(body.target, admin.id, true)
})
