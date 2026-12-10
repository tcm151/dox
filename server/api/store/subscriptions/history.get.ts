import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    return await new SubscriptionManager()
        .getMembershipHistoryForUser(user.id)
})
