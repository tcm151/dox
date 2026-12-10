import { CheckoutManager } from "@@/server/utils/payments/CheckoutManager"
import type { CheckoutPurchaseHistoryItem } from "@@/shared/types/payments"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)

    const checkouts = await new CheckoutManager()
        .getUserCheckoutHistory(user.id)

    return checkouts.filter((checkout: CheckoutPurchaseHistoryItem) => checkout.items.some(item => item.product))
})
