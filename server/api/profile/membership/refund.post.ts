import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { recordIdRule } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const { expectedInvoiceId } = getQuery(event)

    new RequestValidator("MembershipRefund")
        .optional(expectedInvoiceId, recordIdRule("subscriptionInvoice"), "expectedInvoiceId")
        .confirm()

    const membership = await new SubscriptionManager()
        .getCurrentMembershipForUser(user.id)

    if (!membership) {
        throw httpError(404, "Membership not found.")
    }

    const latestInvoice = membership.invoices.find(({ id }) => id === membership.latestInvoiceId)
    if (!latestInvoice) {
        throw httpError(409, "No membership invoice is available for refund.")
    }
    if (expectedInvoiceId !== undefined && expectedInvoiceId !== latestInvoice.id) {
        throw httpError(409, "The latest membership invoice changed. Refresh Purchase History before requesting a refund.")
    }

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .refund(latestInvoice.id, user.id)
})
