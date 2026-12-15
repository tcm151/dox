import type { SubscriptionTierDraftInput } from "@@/shared/types/requests"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const input = await readBody<SubscriptionTierDraftInput>(event)
    return await new SubscriptionManager().createTier(input)
})
