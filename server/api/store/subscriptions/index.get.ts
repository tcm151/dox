import type { MembershipOffer, ProductCatalog } from "@@/shared/types/payments"
import { SubscriptionPurchaseWorkflow } from "@@/server/utils/payments/SubscriptionPurchaseWorkflow"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewMembershipOffers()

    const config = useRuntimeConfig(event)
    const catalog: ProductCatalog<MembershipOffer> = {
        currency: config.payments.currency,
        offers: await SubscriptionPurchaseWorkflow.getMembershipOffers(),
    }

    return catalog
})
