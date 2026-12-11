import { createError } from "h3"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const membership = await new SubscriptionManager()
        .getCurrentMembershipForUser(user.id)
    
    if (!membership) {
        throw createError({ statusCode: 404, statusMessage: "Membership not found." })
    }
    return membership
})
