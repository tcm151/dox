import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const config = useRuntimeConfig(event)

    return await new SubscriptionManager(config)
        .getMembershipHistoryForUser(user.id)
})
