import type { ProductCatalog, TokenPackageOffer } from "@@/shared/types/payments"
import { ProductPurchaseWorkflow } from "@@/server/utils/payments/ProductPurchaseWorkflow"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewTokenOffers()

    const config = useRuntimeConfig(event)
    const catalog: ProductCatalog<TokenPackageOffer> = {
        currency: config.payments.currency,
        offers: await ProductPurchaseWorkflow.getTokenPackageOffers(),
    }

    return catalog
})
