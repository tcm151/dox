import type { TokenPackage } from "@@/shared/types/payments"
import type { ProductCatalog } from "@@/shared/types/requests"
import { ProductManager } from "@@/server/utils/payments/ProductManager"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewTokenOffers()

    const config = useRuntimeConfig(event)
    const catalog: ProductCatalog<TokenPackage> = {
        currency: config.payments.currency,
        offers: await ProductManager.getTokenPackageOffers(),
    }

    return catalog
})
