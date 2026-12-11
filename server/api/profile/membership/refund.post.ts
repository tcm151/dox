import { createError } from "h3"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const membership = await new SubscriptionManager()
        .getCurrentMembershipForUser(user.id)

    if (!membership) {
        throw createError({ statusCode: 404, statusMessage: "Membership not found." })
    }

    const latestInvoice = membership.invoices.find(({ id }) => id === membership.latestInvoiceId)
    if (!latestInvoice) {
        throw createError({ statusCode: 409, statusMessage: "No membership invoice is available for refund." })
    }

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .refund(latestInvoice.id, user.id)
})
