import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const membership = await new SubscriptionManager()
        .getCurrentMembershipForUser(user.id)
    
    if (!membership) {
        throw httpError(404, "Membership not found.")
    }
    return membership
})
