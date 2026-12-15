import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async () => {
    return await new SubscriptionManager()
        .getTiers()
})
