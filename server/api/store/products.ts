import type { ProductCatalog, TokenPackageOffer } from "@@/shared/types/payments"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { ProductPurchaseWorkflow } from "@@/server/utils/payments/ProductPurchaseWorkflow"

export default defineEventHandler(async () => {
    const catalog: ProductCatalog<TokenPackageOffer> = {
        currency: PaymentService.getPaymentCurrency(),
        offers: await ProductPurchaseWorkflow.getTokenPackageOffers(),
    }

    return catalog
})
