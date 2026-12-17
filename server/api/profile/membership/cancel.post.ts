import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"
import { Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const { expectedMembershipId } = getQuery(event)

    new Validator("MembershipCancellation")
        .optional(expectedMembershipId, (v, id) => v.recordId(id, "expectedMembershipId", "subscription"))
        .confirm()

    const membership = await new SubscriptionManager()
        .getCurrentMembershipForUser(user.id)

    if (!membership) {
        throw httpError(404, "Membership not found.")
    }
    if (expectedMembershipId !== undefined && expectedMembershipId !== membership.id) {
        throw httpError(409, "Your current membership changed. Refresh Purchase History before canceling.")
    }

    const config = useRuntimeConfig(event)
    return await PaymentService.fromRuntimeConfig(config)
        .cancelMembership(membership.id, user.id)
})
