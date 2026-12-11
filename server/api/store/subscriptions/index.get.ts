import type { Membership } from "@@/shared/types/payments"
import type { ProductCatalog } from "@@/shared/types/requests"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewMembershipOffers()

    const config = useRuntimeConfig(event)
    const catalog: ProductCatalog<Membership> = {
        currency: config.payments.currency,
        offers: await new SubscriptionManager().getMembershipOffers(),
    }

    return catalog
})
